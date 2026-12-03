import { randomUUID } from 'node:crypto'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { ensureReceptionUser, RECEPTION } from './support/reception-user'

// Gustavo's report: a new pet, «Iniciar atención», the motivo typed, «Marcar como atendido», and the
// history said there were no consultations (the draft was only created on the first manual save).
// Desktop only: the consultation screen is the same on phones, and the arrival form is covered there.

/** Letters only: search text with digits is not used as a pet name. */
function uniquePetName() {
  const letters = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26)))
  return `Visita ${letters.join('')}`
}

async function registerNewPatient(page: Page, petName: string) {
  await page.goto('/llegada')
  await page.getByRole('searchbox').fill(petName)
  await page.getByRole('link', { name: 'Registrar nuevo paciente' }).click()
  await expect(page.getByText('Sugerido')).toBeVisible()
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(petName)
  const next = page.getByRole('button', { name: /^Siguiente/ })
  await page.getByText('Canino').click()
  await page.getByText('Macho', { exact: true }).click()
  await next.click()
  await expect(page.getByRole('heading', { name: 'Propietario', exact: true })).toBeVisible()
  await page.getByLabel('Nombres').fill('Prueba')
  await page.getByLabel('Apellidos').fill('Visita')
  await next.click()
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()
  await expect(page.getByText(`${petName} está en la cola`)).toBeVisible()
}

async function startFromQueue(page: Page, petName: string) {
  await page.goto('/cola')
  await page.getByRole('button', { name: new RegExp(`^Turno \\d+, ${petName}$`) }).click()
  await page.getByRole('button', { name: 'Iniciar atención' }).click()
  // The expediente; the visit's draft exists from the start, so it offers to continue it.
  await expect(page).toHaveURL(/\/pacientes\/.+\?visita=/)
  await page.getByRole('link', { name: 'Continuar borrador' }).click()
  await expect(page).toHaveURL(/\/consultas\/[^/]+\/editar$/)
}

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, 'Same consultation screen on phones; the arrival flow is covered there')
})

test('what is typed in the consultation reaches the history (Gustavo’s steps)', async ({ page }) => {
  const petName = uniquePetName()
  await registerNewPatient(page, petName)
  await startFromQueue(page, petName)

  await page.getByLabel('Motivo de consulta').fill('Vómitos desde ayer')
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()

  // Diagnosis and plan are still blank: the visit isn't finished and nothing typed is lost.
  await expect(page.getByText('Faltan datos para cerrar la consulta')).toBeVisible()
  await expect(page.getByText(/Completa: A — Diagnóstico, P — Plan\./)).toBeVisible()
  await expect(page.getByLabel('A — Diagnóstico')).toBeFocused()
  await expect(page.getByLabel('Motivo de consulta')).toHaveValue('Vómitos desde ayer')

  await page.getByLabel('A — Diagnóstico').fill('Gastritis aguda')
  await page.getByLabel('P — Plan').fill('Dieta blanda tres días')
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page).toHaveURL(/\/cola$/)

  await page.getByRole('button', { name: /^Atendidos/ }).click()
  await page.getByRole('button', { name: new RegExp(`^Turno \\d+, ${petName}$`) }).click()
  await page.getByRole('link', { name: 'Ver expediente' }).click()
  await page.getByRole('link', { name: 'Ver historial clínico' }).click()
  await expect(page.getByText('Este paciente aún no tiene consultas registradas')).toBeHidden()
  await expect(page.getByText('Vómitos desde ayer')).toBeVisible()
  await expect(page.getByText('Cerrada').first()).toBeVisible()
})

test('a draft is autosaved, kept by «Devolver a la cola», and continued when the visit restarts', async ({ page }) => {
  const petName = uniquePetName()
  await registerNewPatient(page, petName)
  await startFromQueue(page, petName)

  await page.getByLabel('Motivo de consulta').fill('Cojera')
  await expect(page.getByText(/Borrador guardado a las/)).toBeVisible()
  await page.getByRole('button', { name: 'Devolver a la cola' }).click()
  await expect(page).toHaveURL(/\/cola$/)

  await startFromQueue(page, petName)
  await expect(page.getByLabel('Motivo de consulta')).toHaveValue('Cojera')
})

async function signIn(browser: Browser, email: string, password: string) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await page.goto('/iniciar-sesion')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/llegada$/)
  return { context, page }
}

// Reviewer's gap: recepción (no consultation permissions) presses «Iniciar atención», so no draft is
// created then. The vet's «Nueva consulta» must still be the visit's consultation: «Marcar como
// atendido» checks it and closes it, and it never stays in «Borrador».
test('recepción starts the visit; the vet’s «Nueva consulta» belongs to it and «Marcar como atendido» checks and closes it', async ({ browser, request }) => {
  await ensureReceptionUser()
  const petName = uniquePetName()
  const created = await request.post('/api/arrivals/new-patient', {
    data: {
      clientRequestId: randomUUID(),
      confirmNotDuplicate: true,
      owner: { newPerson: { firstNames: 'Prueba', lastNames: 'Recepción' } },
      patient: { fileNumber: null, name: petName, species: 'DOG', sex: 'MALE' },
    },
  })
  expect(created.ok()).toBe(true)
  const { entry } = (await created.json()) as { entry: { id: string; turnNumber: number; patient: { id: string } } }

  // Recepción starts it: the expediente opens, with no consultation buttons for them.
  const reception = await signIn(browser, RECEPTION.email, RECEPTION.password)
  await reception.page.goto('/cola')
  await reception.page.getByRole('button', { name: `Turno ${entry.turnNumber}, ${petName}` }).click()
  await reception.page.getByRole('button', { name: 'Iniciar atención' }).click()
  await expect(reception.page).toHaveURL(/\/pacientes\/.+\?visita=/)
  await expect(reception.page.getByRole('link', { name: /Nueva consulta|Continuar borrador/ })).toHaveCount(0)
  await reception.context.close()

  // The vet takes it over and writes the consultation from the expediente.
  const vet = await signIn(browser, process.env.SEED_VET_EMAIL!, process.env.SEED_VET_PASSWORD!)
  const taken = await vet.page.request.post(`/api/queue/entries/${entry.id}/take-over`, { data: {} })
  expect(taken.ok()).toBe(true)
  const { href } = (await taken.json()) as { href: string }
  const { page } = vet
  await page.goto(href)
  await page.getByRole('link', { name: 'Nueva consulta' }).click()
  await page.getByLabel('Motivo de consulta').fill('Prurito')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page).toHaveURL(/\/consultas\/[^/]+$/)

  // Linked to the visit: the expediente continues it, and finishing checks it.
  await page.goto(href)
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page.getByRole('region', { name: 'Atención de hoy' }).getByRole('alert')).toContainText('Falta: A — Diagnóstico, P — Plan.')

  await page.getByRole('link', { name: 'Continuar borrador' }).click()
  await expect(page.getByLabel('Motivo de consulta')).toHaveValue('Prurito')
  await page.getByLabel('A — Diagnóstico').fill('Dermatitis alérgica')
  await page.getByLabel('P — Plan').fill('Baño medicado')
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page).toHaveURL(/\/cola$/)

  // One consultation, closed: nothing left in «Borrador».
  await page.goto(`/consultas/paciente/${entry.patient.id}`)
  await expect(page.getByText('Prurito')).toBeVisible()
  await expect(page.getByText('Cerrada').first()).toBeVisible()
  await expect(page.getByText('Borrador', { exact: true })).toHaveCount(0)
  await vet.context.close()
})
