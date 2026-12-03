import { randomUUID } from 'node:crypto'

import { expect, test, type APIRequestContext, type Browser } from '@playwright/test'

import 'dotenv/config'

// These tests write to the local database. Each one creates its own arrival through
// the API and acts on that entry only, so parallel runs don't fight over the queue head.

async function arrive(request: APIRequestContext, petQuery: string) {
  const search = await request.post('/api/arrival/search', { data: { q: petQuery } })
  const { patients } = (await search.json()) as { patients: { id: string }[] }
  const response = await request.post('/api/arrivals', {
    data: { clientRequestId: randomUUID(), patientId: patients[0].id, allowDuplicate: true },
  })
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { entry: { id: string; turnNumber: number } }).entry
}

test('shows a new arrival in the waiting list', async ({ page, request }) => {
  const entry = await arrive(request, 'firulais')
  await page.goto('/cola')

  await expect(page.getByRole('button', { name: `Turno ${entry.turnNumber}, Firulais` })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Llamar siguiente: Turno \d+/ })).toBeVisible()
})

test('starts a consultation, opens the expediente and finishes it', async ({ page, request }) => {
  const entry = await arrive(request, 'nube')
  await page.goto('/cola')

  await page.getByRole('button', { name: `Turno ${entry.turnNumber}, Nube` }).click()
  await page.getByRole('button', { name: 'Iniciar atención' }).click()

  await expect(page).toHaveURL(/\/pacientes\/.+\?visita=/)
  await expect(page.getByRole('heading', { name: 'Nube' })).toBeVisible()

  // Attended = the visit's consultation closed. Its draft exists but is blank: refused, listing what's missing.
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page.getByRole('region', { name: 'Atención de hoy' }).getByRole('alert')).toContainText(
    'Falta: Motivo de consulta, A — Diagnóstico, P — Plan.',
  )

  await page.getByRole('link', { name: 'Continuar borrador' }).click()
  await expect(page).toHaveURL(/\/consultas\/[^/]+\/editar$/)
  await page.getByLabel('Motivo de consulta').fill('Control')
  await page.getByLabel('A — Diagnóstico').fill('Sano')
  await page.getByLabel('P — Plan').fill('Sin tratamiento')
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()

  await expect(page).toHaveURL(/\/cola$/)
  await page.getByRole('button', { name: /^Atendidos/ }).click()
  await expect(page.getByRole('button', { name: `Turno ${entry.turnNumber}, Nube` })).toBeVisible()
})

test('pins an emergency to the top and marks a no-show', async ({ page, request }) => {
  const entry = await arrive(request, 'nina')
  await page.goto('/cola')
  const row = page.getByRole('button', { name: `Turno ${entry.turnNumber}, Nina` })

  await row.click()
  await page.getByRole('button', { name: /Marcar emergencia/ }).click()
  await expect(page.getByRole('heading', { name: /Emergencias/ })).toBeVisible()

  // The sheet stays open after an emergency toggle, for further changes.
  await page.getByRole('button', { name: 'Quitar emergencia' }).waitFor()
  await page.getByRole('button', { name: 'No se presentó' }).click()
  // The sheet closes once the change is saved.
  await expect(page.getByRole('button', { name: 'No se presentó' })).toBeHidden()
  await page.getByRole('button', { name: /^No se presentaron/ }).click()
  await expect(row).toBeVisible()

  await row.click()
  await page.getByRole('button', { name: 'Reintegrar' }).click()
  await expect(page.getByRole('button', { name: 'Reintegrar' })).toBeHidden()
  await page.getByRole('button', { name: /^En espera/ }).click()
  await expect(row).toBeVisible()
})

test('switches views in the URL without asking the server for the page again', async ({ page }) => {
  await page.goto('/cola')
  await expect(page.getByRole('button', { name: /^En espera/ })).toHaveAttribute('aria-pressed', 'true')

  // Anything but the queue poll: a document or a server-component (RSC) request for /cola.
  const pageRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/cola') pageRequests.push(`${request.method()} ${url.pathname}${url.search}`)
  })

  await page.getByRole('button', { name: /^Atendidos/ }).click()
  await expect(page).toHaveURL(/\/cola\?ver=atendidos$/)
  await expect(page.getByRole('button', { name: /^Atendidos/ })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: /^En espera/ }).click()
  await expect(page).toHaveURL(/\/cola$/)
  await expect(page.getByRole('button', { name: /^En espera/ })).toHaveAttribute('aria-pressed', 'true')
  expect(pageRequests).toEqual([])

  // The view still comes from the URL on a full load.
  await page.goto('/cola?ver=atendidos')
  await expect(page.getByRole('button', { name: /^Atendidos/ })).toHaveAttribute('aria-pressed', 'true')
})

test('closes the detail with Escape and returns focus to the row', async ({ page, request }) => {
  const entry = await arrive(request, 'copito')
  await page.goto('/cola')
  const row = page.getByRole('button', { name: `Turno ${entry.turnNumber}, Copito` })

  await row.click()
  await expect(page.getByRole('heading', { name: 'Copito' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Iniciar atención' })).toBeHidden()
  await expect(row).toBeFocused()
})

test('shows the phone detail as a modal dialog', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'Desktop shows a side pane, not a modal')
  const entry = await arrive(request, 'simba')
  await page.goto('/cola')

  await page.getByRole('button', { name: `Turno ${entry.turnNumber}, Simba` }).click()
  await expect(page.getByRole('dialog', { name: 'Simba' })).toBeVisible()
  // Everything behind the sheet is out of reach, including the app shell's header and tab bar.
  await expect(page.locator('header[data-shell-chrome]')).toHaveJSProperty('inert', true)
  await expect(page.locator('nav[data-shell-chrome]').last()).toHaveJSProperty('inert', true)
  await page.keyboard.press('Escape')
  await expect(page.locator('header[data-shell-chrome]')).toHaveJSProperty('inert', false)
})

test('puts a started consultation back in the queue and reopens the same visit', async ({ request }) => {
  const entry = await arrive(request, 'rocky')
  const act = async (action: string) => {
    const response = await request.post(`/api/queue/entries/${entry.id}/${action}`, { data: {} })
    expect(response.ok()).toBe(true)
    return ((await response.json()) as { entry: { status: string; visitId: string | null } }).entry
  }

  const started = await act('start')
  expect(started.visitId).not.toBeNull()

  // «Devolver a la cola»: the visit is cancelled, never deleted, and not offered to open.
  const released = await act('release')
  expect(released).toMatchObject({ status: 'WAITING', visitId: null })

  const restarted = await act('start')
  expect(restarted.visitId).toBe(started.visitId)

  // The visit's consultation draft is still blank: «Marcar como atendido» is refused, listing what's missing.
  const refused = await request.post(`/api/queue/entries/${entry.id}/finish`, { data: {} })
  expect(refused.status()).toBe(409)
  const body = (await refused.json()) as { error: { code: string; details: { missing: { label: string }[] } } }
  expect(body.error.code).toBe('CONSULTATION_INCOMPLETE')
  expect(body.error.details.missing.map((field) => field.label)).toEqual(['Motivo de consulta', 'A — Diagnóstico', 'P — Plan'])
})

/** A second session, as the seeded vet (no `queue:supervise`). */
async function signInAsVet(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await page.goto('/iniciar-sesion')
  await page.getByLabel('Correo electrónico').fill(process.env.SEED_VET_EMAIL!)
  await page.getByLabel('Contraseña', { exact: true }).fill(process.env.SEED_VET_PASSWORD!)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/llegada$/)
  return context
}

test('only the starter or a supervisor puts a consultation back in the queue', async ({ browser, request }) => {
  const entry = await arrive(request, 'simba')
  const started = await request.post(`/api/queue/entries/${entry.id}/start`, { data: {} })
  expect(started.ok()).toBe(true)

  const vet = await signInAsVet(browser)
  const denied = await vet.request.post(`/api/queue/entries/${entry.id}/release`, { data: {} })
  expect(denied.status()).toBe(403)
  await vet.close()

  // The admin started it (and may supervise anyway).
  const released = await request.post(`/api/queue/entries/${entry.id}/release`, { data: {} })
  expect(released.ok()).toBe(true)
})

/** A throwaway patient with its own owner, enqueued: safe to delete without touching seeded data. */
async function arriveNewPatient(request: APIRequestContext) {
  const tag = randomUUID().replace(/[^a-f]/g, '').slice(0, 6)
  const response = await request.post('/api/arrivals/new-patient', {
    data: {
      clientRequestId: randomUUID(),
      confirmNotDuplicate: true,
      owner: { newPerson: { firstNames: 'Prueba', lastNames: `Eliminado ${tag}` } },
      patient: { fileNumber: null, name: `Borrado ${tag}`, species: 'DOG', sex: 'MALE' },
    },
  })
  expect(response.ok()).toBe(true)
  const { entry } = (await response.json()) as { entry: { id: string; patient: { id: string } } }
  return { entry, patient: entry.patient }
}

for (const { title, closeWith, reopenWith } of [
  { title: 'restoring a cancelled turn', closeWith: null, reopenWith: 'restore' },
  { title: 'reinstating a no-show', closeWith: 'no-show', reopenWith: 'reinstate' },
]) {
  test(`refuses ${title} once the patient was deleted`, async ({ request }) => {
    const { entry, patient } = await arriveNewPatient(request)
    if (closeWith) expect((await request.post(`/api/queue/entries/${entry.id}/${closeWith}`, { data: {} })).ok()).toBe(true)
    expect((await request.delete(`/api/patients/${patient.id}`)).ok()).toBe(true)

    const reopened = await request.post(`/api/queue/entries/${entry.id}/${reopenWith}`, { data: {} })
    expect(reopened.status()).toBe(409)
    expect(((await reopened.json()) as { error: { code: string } }).error.code).toBe('PATIENT_DELETED')
  })
}
