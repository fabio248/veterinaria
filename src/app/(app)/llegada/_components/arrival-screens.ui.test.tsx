import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import type { PatientHit } from '@/modules/arrival/schema/search.schema'
import type { QueueEntryView } from '@/modules/queue/schema/queue.schema'

import { AttachForm } from './AttachForm'
import { SearchResultRow } from './SearchResultRow'
import { Ticket } from './Ticket'

const post = vi.fn()
const del = vi.fn()

vi.mock('@/lib/http/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/http/api-client')>()),
  api: { post: (...args: unknown[]) => post(...args), delete: (...args: unknown[]) => del(...args) },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }))

function withQueryClient(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

beforeEach(() => {
  post.mockReset()
  del.mockReset()
  sessionStorage.clear()
})

const HIT: PatientHit = {
  id: 'p1',
  fileNumber: '2026-2',
  name: 'Canela',
  species: 'DOG',
  speciesOther: null,
  sex: 'FEMALE',
  breed: 'Chihuahua',
  birthDate: '2024-06-01',
  birthDateEstimated: true,
  lastVisitAt: '2026-11-20T16:00:00.000Z',
  owner: { id: 'o1', displayName: 'Rosa Idalia Alvarado', phoneMasked: '••••-0921', duiMasked: null },
  matchedOn: ['petName'],
  matchedPerson: null,
  todayEntries: [{ id: 'e11', turnNumber: 11, status: QueueStatus.WAITING }],
}

describe('SearchResultRow', () => {
  it('is one link with who, whose, how to tell it apart and today’s turn in words', () => {
    render(
      <ul>
        <SearchResultRow hit={HIT} today="2026-12-01" />
      </ul>,
    )
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', ROUTES.arrivalPatient('p1'))
    expect(link).toHaveTextContent('Canela')
    expect(link).toHaveTextContent('Hembra')
    expect(link).toHaveTextContent('2026-2')
    expect(screen.getByText('Rosa Idalia Alvarado')).toBeInTheDocument()
    expect(screen.getByText('••••-0921')).toBeInTheDocument()
    expect(link).toHaveTextContent('Canino · Chihuahua · ~2 años · últ. visita 20 nov')
    // «Ya en la cola hoy»: text and a clock icon, not color alone.
    const badge = screen.getByText('En la cola · Turno 11')
    expect(badge.querySelector('svg')).not.toBeNull()
    expect(link).toHaveTextContent('Coincide: nombre de la mascota')
  })
})

describe('AttachForm', () => {
  const props = {
    patient: {
      id: 'p1',
      name: 'Toby',
      fileNumber: '2026-9',
      species: 'DOG' as const,
      speciesOther: null,
      sex: 'MALE' as const,
      breed: 'Criollo',
      birthDate: null,
      birthDateEstimated: false,
    },
    owner: { displayName: 'Rosa Idalia Alvarado', phoneMasked: '••••-0921' },
    companions: [],
    activeEntries: [],
  }

  it('summarizes the patient and offers the owner, emergency, reasons and note', () => {
    render(withQueryClient(<AttachForm {...props} />))
    expect(screen.getByRole('heading', { level: 1, name: 'Agregar a la cola' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a la búsqueda' })).toHaveAttribute('href', ROUTES.arrival)
    expect(screen.getByText('Canino · Criollo')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Rosa Idalia Alvarado/ })).toBeChecked()
    expect(screen.getByRole('switch', { name: /Emergencia/ })).not.toBeChecked()
    expect(screen.getByRole('group', { name: /Motivo/ })).toBeInTheDocument()
    expect(screen.getByLabelText(/Nota/)).toHaveAccessibleDescription('Visible para el médico en la cola.')
  })

  it('warns when the pet is already in today’s queue and asks to add it again', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({ entry: { id: 'e2' } })
    render(
      withQueryClient(
        <AttachForm
          {...props}
          activeEntries={[{ id: 'e1', turnNumber: 4, status: QueueStatus.WAITING, arrivedAt: '2026-12-01T16:00:00.000Z' }]}
        />,
      ),
    )
    expect(screen.getByRole('status')).toHaveTextContent('Toby ya está en la cola')
    await user.click(screen.getByRole('button', { name: 'Agregar otra vez' }))
    expect(post).toHaveBeenCalledWith(API_ROUTES.arrivals, expect.objectContaining({ patientId: 'p1', allowDuplicate: true }))
  })
})

const ENTRY: QueueEntryView = {
  id: 'e12',
  turnNumber: 12,
  status: QueueStatus.WAITING,
  isEmergency: false,
  reasons: ['CONSULTATION'],
  note: null,
  arrivedAt: '2026-12-01T16:48:00.000Z',
  calledAt: null,
  startedAt: null,
  cancelReason: null,
  noShowAuto: false,
  visitId: null,
  timesToday: 1,
  patient: {
    id: 'p1',
    name: 'Kira',
    fileNumber: '2026-23',
    species: 'DOG',
    speciesOther: null,
    sex: 'FEMALE',
    isNew: true,
    canDelete: true,
  },
  owner: { id: 'o1', displayName: 'Ana López', phoneMasked: null },
  broughtBy: null,
  attendingBy: null,
}

describe('Ticket', () => {
  it('shows the turn as the hero, what to say and the entry’s facts', () => {
    render(withQueryClient(<Ticket initialEntry={ENTRY} />))
    expect(screen.getByText('Kira está en la cola')).toBeInTheDocument()
    expect(screen.getByText('12')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Dile a la persona: turno 12')
    expect(screen.getByText('Kira · Expediente 2026-23 (nuevo)')).toBeInTheDocument()
    expect(screen.getByText('Ana López')).toBeInTheDocument()
    expect(screen.getByText('Consulta')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver la cola' })).toHaveAttribute('href', ROUTES.queue)
  })

  it('asks what to undo for a new patient, and cancels only the turn on «Solo quitar de la cola»', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({ entry: { ...ENTRY, status: QueueStatus.CANCELLED } })
    render(withQueryClient(<Ticket initialEntry={ENTRY} />))

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    const choice = screen.getByRole('group', { name: '¿Qué quieres deshacer?' })
    expect(within(choice).getByRole('button', { name: 'Quitar y eliminar el paciente (registro por error)' })).toBeInTheDocument()

    await user.click(within(choice).getByRole('button', { name: 'Solo quitar de la cola' }))
    expect(await screen.findByText('Turno 12 cancelado.')).toBeInTheDocument()
    expect(del).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument()
  })
})
