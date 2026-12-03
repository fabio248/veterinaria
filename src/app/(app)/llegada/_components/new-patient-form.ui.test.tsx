import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent, { PointerEventsCheckLevel, type UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { API_FAILURE, ApiRequestError } from '@/lib/http/api-client'
import { ERROR_CODE } from '@/lib/errors'
import { API_ROUTES } from '@/lib/routes'
import { createTestQueryClient } from '@/test/query-client'

import { NewPatientForm, SUBMIT_ARM_MS } from './NewPatientForm'

const post = vi.fn()
/** The owner step's live lookup, kept apart so it never eats a save's mocked answer. */
const lookup = vi.fn()
const replace = vi.fn()

vi.mock('@/lib/http/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/http/api-client')>()),
  api: {
    get: vi.fn(async () => ({ suggested: '2026-23' })),
    post: (path: string, ...args: unknown[]) =>
      path === '/api/arrivals/owner-lookup' ? lookup(path, ...args) : post(path, ...args),
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))

/**
 * Names in the form while every field of the three steps is filled, as the single-page form
 * had them before it was split (only checked radios and checkboxes count).
 */
const BASE_FORM_DATA_KEYS = [
  'fileNumber',
  'petName',
  'species',
  'sex',
  'ageMode',
  'ageAmount',
  'ageUnit',
  'breed',
  'ownerPhone',
  'ownerFirstNames',
  'ownerLastNames',
  'ownerDui',
  'broughtBy',
  'reasons',
]

function renderForm() {
  const client = createTestQueryClient()
  return render(
    <QueryClientProvider client={client}>
      <NewPatientForm initialOwner={null} />
    </QueryClientProvider>,
  )
}

const next = () => screen.getByRole('button', { name: /^Siguiente/ })
const currentStep = () => screen.getByRole('list', { name: 'Pasos del registro' }).querySelector('[aria-current="step"]')

const saveButton = () => screen.getByRole('button', { name: 'Guardar y agregar a la cola' })

/** Step 3 has been on screen long enough for «Guardar» to accept a tap. */
async function waitForSaveArmed() {
  await act(() => new Promise((resolve) => setTimeout(resolve, SUBMIT_ARM_MS + 50)))
}

async function save(user: UserEvent) {
  await waitForSaveArmed()
  await user.click(saveButton())
}

async function fillPet(user: UserEvent) {
  await user.type(screen.getByLabelText('Nombre'), 'Kira')
  await user.click(screen.getByText('Felino'))
  await user.click(screen.getByText('Hembra'))
}

async function fillOwner(user: UserEvent) {
  await user.type(screen.getByLabelText('Nombres'), 'Ana')
  await user.type(screen.getByLabelText('Apellidos'), 'López')
}

beforeEach(() => {
  post.mockReset()
  lookup.mockReset()
  lookup.mockResolvedValue({ byDui: null, byPhone: [] })
  replace.mockReset()
  sessionStorage.clear()
})

describe('NewPatientForm steps', () => {
  it('starts on «Mascota» with the other steps hidden but mounted', async () => {
    renderForm()
    await screen.findByText('Sugerido')
    expect(currentStep()).toHaveTextContent('1 · Mascota')
    expect(screen.getByRole('heading', { level: 2, name: 'Mascota' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Propietario' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombres')).not.toBeVisible()
  })

  it('blocks «Siguiente» on this step’s missing fields only, and focuses the first one', async () => {
    const user = userEvent.setup()
    renderForm()
    await screen.findByText('Sugerido')

    await user.click(next())
    expect(screen.getByRole('alert')).toHaveTextContent('Faltan 3 datos')
    expect(screen.getByLabelText('Nombre')).toHaveFocus()
    expect(screen.getByText('Escribe el nombre de la mascota')).toBeInTheDocument()
    // The owner's required names are not reported yet.
    expect(screen.queryByText('Escribe el nombre del propietario')).not.toBeInTheDocument()
    expect(currentStep()).toHaveTextContent('1 · Mascota')

    await fillPet(user)
    await user.click(next())
    const heading = screen.getByRole('heading', { level: 2, name: 'Propietario' })
    expect(heading).toHaveFocus()
    expect(currentStep()).toHaveTextContent('2 · Propietario')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/Paso 2 de 3/)).toHaveAttribute('aria-live', 'polite')

    await user.click(next())
    expect(screen.getByRole('alert')).toHaveTextContent('Faltan 2 datos')
    expect(screen.getByLabelText('Nombres')).toHaveFocus()
  })

  it('keeps every value when going back and forth', async () => {
    const user = userEvent.setup()
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)

    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Mascota' })).toHaveFocus()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Kira')
    expect(screen.getByRole('radio', { name: 'Felino' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Hembra' })).toBeChecked()

    await user.click(next())
    expect(screen.getByLabelText('Nombres')).toHaveValue('Ana')
    expect(screen.getByLabelText('Apellidos')).toHaveValue('López')
  })

  it('submits once at the end, with the same fields and request as the single-page form', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({ entry: { id: 'e1' } })
    const { container } = renderForm()
    await screen.findByText('Sugerido')

    await fillPet(user)
    await user.type(screen.getByLabelText(/Cantidad/), '2')
    await user.type(screen.getByLabelText(/Raza/), 'Mestiza')
    await user.click(next())
    await user.type(screen.getByLabelText(/Teléfono celular/), '7123-4567')
    await fillOwner(user)
    await user.type(screen.getByLabelText(/DUI/), '00000000-0')
    await user.click(next())
    await user.click(screen.getByText('Vacunas'))
    await user.type(screen.getByLabelText(/Nota/), 'Hola')

    const forms = container.querySelectorAll('form')
    expect(forms).toHaveLength(1)
    expect([...new FormData(forms[0]).keys()]).toEqual(BASE_FORM_DATA_KEYS)
    expect(screen.getAllByRole('button', { name: /Guardar y agregar a la cola/ })).toHaveLength(1)
    expect(post).not.toHaveBeenCalled()

    await save(user)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(API_ROUTES.arrivalsNewPatient, {
      confirmNotDuplicate: false,
      owner: { newPerson: { firstNames: 'Ana', lastNames: 'López', phone: '7123-4567', dui: '00000000-0' } },
      patient: {
        fileNumber: null,
        name: 'Kira',
        species: 'CAT',
        speciesOther: undefined,
        sex: 'FEMALE',
        breed: 'Mestiza',
        birth: { kind: 'approx', value: 2, unit: 'years' },
      },
      broughtBy: undefined,
      isEmergency: false,
      reasons: ['VACCINATION'],
      note: 'Hola',
      clientRequestId: expect.any(String),
    })
    await vi.waitFor(() => expect(replace).toHaveBeenCalled())
  })

  it('goes back to «Mascota» and focuses the file number when the server says it is taken', async () => {
    const user = userEvent.setup()
    post.mockRejectedValue(new ApiRequestError(API_FAILURE.HTTP, 409, ERROR_CODE.FILE_NUMBER_TAKEN))
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)
    await user.click(next())

    await save(user)
    const fileNumber = await screen.findByLabelText('Nº de expediente')
    await vi.waitFor(() => expect(fileNumber).toHaveFocus())
    expect(currentStep()).toHaveTextContent('1 · Mascota')
    expect(fileNumber).toHaveAttribute('aria-invalid', 'true')
    expect(fileNumber).toHaveAccessibleDescription(/Ese nº de expediente ya está en uso/)
  })

  it('shows the owner step with the chosen person after «Usar a …» in the duplicate panel', async () => {
    const user = userEvent.setup()
    post.mockRejectedValueOnce(
      new ApiRequestError(API_FAILURE.HTTP, 409, ERROR_CODE.POSSIBLE_DUPLICATE_PERSON, {
        candidates: [{ id: 'p1', displayName: 'María Elena López', phoneMasked: '••••-5512', pets: [], petCount: 0 }],
      }),
    )
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)
    await user.click(next())
    await save(user)

    const panel = await screen.findByRole('region', { name: '¿Es alguno de estos?' })
    await user.click(within(panel).getByRole('button', { name: 'Usar a María Elena López' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Propietario' })).toHaveFocus()
    expect(screen.getByText('Propietario:')).toBeVisible()
    expect(screen.queryByLabelText('Nombres')).not.toBeInTheDocument()
    // The rejected save is resolved: its «Ese teléfono ya está registrado» must not linger.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('offers an existing owner as soon as their phone is typed, and links them', async () => {
    const user = userEvent.setup()
    lookup.mockResolvedValue({
      byDui: null,
      byPhone: [
        {
          id: 'p1',
          displayName: 'Fabio Flores',
          phoneMasked: '••••-6733',
          pets: [{ id: 'a1', name: 'Haku', fileNumber: '2026-21' }],
          petCount: 1,
        },
      ],
    })
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await user.type(screen.getByLabelText(/Teléfono celular/), '71236733')

    const useOwner = await screen.findByRole('button', { name: 'Usar a Fabio Flores' })
    expect(lookup).toHaveBeenCalledWith(API_ROUTES.arrivalsOwnerLookup, { phone: '71236733', dui: undefined }, expect.anything())
    expect(screen.getByText('Este teléfono ya es de Fabio Flores.')).toBeVisible()
    expect(screen.getByText('Mascotas: Haku (2026-21)')).toBeVisible()

    await user.click(useOwner)
    expect(screen.getByRole('heading', { level: 2, name: 'Propietario' })).toHaveFocus()
    expect(screen.getByText('Propietario:')).toBeVisible()
    expect(screen.queryByLabelText('Nombres')).not.toBeInTheDocument()
  })

  it('does not look up an incomplete phone', async () => {
    const user = userEvent.setup()
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await user.type(screen.getByLabelText(/Teléfono celular/), '7123')
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
    expect(lookup).not.toHaveBeenCalled()
  })

  it('focuses the companion’s name, then a bad companion phone, when saving fails on step 3', async () => {
    const user = userEvent.setup()
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)
    await user.click(next())
    await user.click(screen.getByRole('radio', { name: /Otra persona/ }))

    const step3 = screen.getByRole('heading', { level: 2, name: 'Hoy' }).closest('section') as HTMLElement
    const companionName = within(step3).getByLabelText('Nombres')
    const companionPhone = within(step3).getByLabelText(/Teléfono/)

    await save(user)
    expect(companionName).toHaveFocus()
    expect(companionName).toHaveAccessibleDescription(/Escribe el nombre de quien lo trae/)
    expect(post).not.toHaveBeenCalled()

    await user.type(companionName, 'Luis')
    await user.type(companionPhone, '12')
    await user.click(saveButton())
    await vi.waitFor(() => expect(companionPhone).toHaveFocus())
    expect(companionPhone).toHaveAttribute('aria-invalid', 'true')
    expect(post).not.toHaveBeenCalled()
  })

  it('ignores the second tap of a double tap on «Siguiente: Hoy», and saves on a tap once step 3 is seen', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({ entry: { id: 'e1' } })
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)

    // Both taps land on the same spot: «Siguiente: Hoy», then «Guardar» right where it was.
    await user.click(screen.getByRole('button', { name: 'Siguiente: Hoy' }))
    // A browser sends that tap past the button (pointer-events: none)…
    expect(getComputedStyle(saveButton()).pointerEvents).toBe('none')
    // …and even a click delivered to it anyway doesn't save.
    await userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never }).click(saveButton())
    expect(post).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 2, name: 'Hoy' })).toBeVisible()

    await save(user)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('arms «Guardar» anew each time step 3 appears', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({ entry: { id: 'e1' } })
    renderForm()
    await screen.findByText('Sugerido')
    await fillPet(user)
    await user.click(next())
    await fillOwner(user)
    await user.click(next())
    await waitForSaveArmed()

    expect(getComputedStyle(saveButton()).pointerEvents).not.toBe('none')

    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    await user.click(next())
    expect(getComputedStyle(saveButton()).pointerEvents).toBe('none')
    await userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never }).click(saveButton())
    expect(post).not.toHaveBeenCalled()
  })
})

describe('NewPatientForm unsaved changes', () => {
  it('asks before «Cancelar» throws away what was typed, and stays when the answer is no', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderForm()
    const cancel = screen.getByRole('link', { name: 'Cancelar' })

    // Nothing typed: leaving is free.
    cancel.addEventListener('click', (event) => event.preventDefault(), { once: true })
    await user.click(cancel)
    expect(confirm).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Nombre'), 'Kira')
    await user.click(cancel)
    expect(confirm).toHaveBeenCalledWith('Tienes datos sin guardar en este formulario. ¿Salir y perderlos?')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Kira')
    confirm.mockRestore()
  })

  it('does not ask when the only data is the pet’s name brought from the search', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    // «Registrar nuevo paciente» after a search with no results hands the search over.
    sessionStorage.setItem('arrival:query', 'kira')
    renderForm()
    expect(await screen.findByDisplayValue('Kira')).toBeInTheDocument()

    const cancel = screen.getByRole('link', { name: 'Cancelar' })
    cancel.addEventListener('click', (event) => event.preventDefault())
    await user.click(cancel)
    expect(confirm).not.toHaveBeenCalled()

    // Changing it is a change.
    await user.type(screen.getByLabelText('Nombre'), 'n')
    await user.click(cancel)
    expect(confirm).toHaveBeenCalledTimes(1)
    confirm.mockRestore()
  })

  it('starts on the pet’s name and forgets the «Llegada» search once the arrival is saved', async () => {
    const user = userEvent.setup()
    sessionStorage.setItem('arrival:search', 'kira')
    post.mockResolvedValue({ entry: { id: 'e1' } })
    renderForm()
    await screen.findByText('Sugerido')
    expect(screen.getByLabelText('Nombre')).toHaveFocus()

    await fillPet(user)
    await user.click(next())
    await fillOwner(user)
    await user.click(next())
    await user.click(screen.getByText('Vacunas'))
    await save(user)
    await vi.waitFor(() => expect(replace).toHaveBeenCalled())
    expect(sessionStorage.getItem('arrival:search')).toBeNull()
  })
})
