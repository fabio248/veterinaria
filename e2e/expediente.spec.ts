import { randomUUID } from 'node:crypto'

import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import 'dotenv/config'

// Dynamic expediente, end to end, as the seeded admin (who also has the clinical permissions).
// The steps share state (the form they publish, the consultation they fill), so they run
// serially and only in the desktop project: publishing changes the form for everyone.

const RUN = randomUUID().slice(0, 6)
const NEW_FIELD = `Pulso femoral ${RUN}`
const SECOND_FIELD = `Nota de manejo ${RUN}`
const RENAMED_FIELD = `Pulso femoral (renombrada) ${RUN}`

test.describe.configure({ mode: 'serial' })
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Publishes forms: runs once, in the desktop project')
})

let entryId = ''
let consultationUrl = ''

async function arrive(request: APIRequestContext, petQuery: string) {
  const search = await request.post('/api/arrival/search', { data: { q: petQuery } })
  const { patients } = (await search.json()) as { patients: { id: string }[] }
  const response = await request.post('/api/arrivals', {
    // Arrives for «Consulta», so the motivo edit has a before and an after.
    data: { clientRequestId: randomUUID(), patientId: patients[0].id, allowDuplicate: true, reasons: ['CONSULTATION'] },
  })
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { entry: { id: string; turnNumber: number } }).entry
}

/**
 * Taps a chip (ChoiceGroup «chip»: the native control is visually hidden, the label is what the
 * user taps), then checks that it took.
 */
async function tapChip(page: Page, role: 'checkbox' | 'radio', name: string) {
  const control = page.getByRole(role, { name, exact: true })
  await control.locator('xpath=ancestor::label[1]').click()
  await expect(control).toBeChecked()
}

async function waitSaved(page: Page) {
  await expect(page.getByRole('status').filter({ hasText: 'Borrador guardado' })).toBeVisible()
}

async function publish(page: Page) {
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Publicar la versión/ })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: /^Publicar versión \d+$/ }).click()
  // The builder reloads from the server (?publicada=N) and keeps the confirmation.
  await expect(page).toHaveURL(/\?publicada=\d+$/)
  await expect(page.getByRole('status').filter({ hasText: /Versión \d+ publicada/ })).toBeVisible()
}

test('admin adds, reorders and retires questions, and publishes', async ({ page }) => {
  await page.goto('/administracion/formularios')
  await page.getByRole('link', { name: 'Editar «Consulta»' }).click()
  await expect(page.getByRole('heading', { name: 'Formulario «Consulta»' })).toBeVisible()

  // Add a number question at the end of the last section.
  await page.getByRole('button', { name: 'Agregar pregunta' }).click()
  await page.getByLabel('Pregunta', { exact: true }).fill(NEW_FIELD)
  await page.getByLabel('Tipo de respuesta').selectOption({ label: 'Número' })
  await page.getByLabel('Unidad (opcional)').fill('lpm')

  // A second question, then reorder: it goes above the first one.
  await page.getByRole('button', { name: 'Agregar pregunta' }).click()
  await page.getByLabel('Pregunta', { exact: true }).fill(SECOND_FIELD)
  await page.getByLabel('Tipo de respuesta').selectOption({ label: 'Respuesta corta' })
  await page.getByRole('button', { name: 'Subir', exact: true }).click()
  const section = page.getByRole('region', { name: 'Sección Resultado' })
  const cards = section.getByRole('article')
  await expect(cards.nth(-2)).toHaveAccessibleName(`Pregunta ${SECOND_FIELD}`)
  await expect(cards.nth(-1)).toHaveAccessibleName(`Pregunta ${NEW_FIELD}`)

  await waitSaved(page)
  await publish(page)

  // Retire the second question (published now: its answers would be kept) and publish again.
  await page.getByRole('button', { name: new RegExp(`^${SECOND_FIELD}`) }).click()
  await page.getByRole('button', { name: 'Retirar', exact: true }).click()
  await page.getByRole('dialog', { name: `¿Retirar «${SECOND_FIELD}»?` }).getByRole('button', { name: 'Retirar pregunta' }).click()
  await expect(page.getByRole('article', { name: `Pregunta ${SECOND_FIELD}` })).toHaveCount(0)
  await waitSaved(page)
  await publish(page)

  await page.getByText(/^Preguntas retiradas/).click()
  await expect(page.getByRole('button', { name: `Restaurar «${SECOND_FIELD}»` })).toBeVisible()
})

test('vet fills a consultation from «Iniciar atención» with the new question and edits the motivo', async ({ page, request }) => {
  const entry = await arrive(request, 'firulais')
  entryId = entry.id
  await page.goto('/cola')
  await page.getByRole('button', { name: `Turno ${entry.turnNumber}, Firulais` }).click()
  await page.getByRole('button', { name: 'Iniciar atención' }).click()

  // The visit's draft exists from «Iniciar atención»: it opens for editing, and autosaves.
  await expect(page).toHaveURL(/\/consultas\/[^/]+\/editar$/)
  const editUrl = page.url()
  await expect(page.getByRole('heading', { name: `Visita · turno ${entry.turnNumber}` })).toBeVisible()

  // Motivo de la visita: saved on each tap.
  await tapChip(page, 'checkbox', 'Vacunas')
  await expect(page.getByText('Motivo guardado.')).toBeVisible()

  await page.getByLabel('Motivo de consulta').fill('Control general')
  await page.getByLabel('A — Diagnóstico').fill('Sano')
  await page.getByLabel('P — Plan').fill('Control en un año')
  await tapChip(page, 'radio', 'Rosadas')
  await page.getByLabel(NEW_FIELD).fill('96')
  await expect(page.getByText(/Borrador guardado a las/)).toBeVisible()
  await expect(page.getByText('Tienes cambios sin guardar.')).toBeHidden()

  await page.reload()
  await expect(page.getByLabel(NEW_FIELD)).toHaveValue('96')

  // «Marcar como atendido» closes the consultation and finishes the visit.
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page).toHaveURL(/\/cola$/)
  consultationUrl = editUrl.replace(/\/editar$/, '')
  await page.goto(consultationUrl)
  await expect(page.getByText(NEW_FIELD)).toBeVisible()
  await expect(page.getByText('96 lpm')).toBeVisible()
})

test('an old record keeps the labels it was captured with', async ({ page }) => {
  expect(consultationUrl).not.toBe('')
  await page.goto('/administracion/formularios/consulta')
  await page.getByRole('button', { name: new RegExp(`^${NEW_FIELD}`) }).click()
  await page.getByLabel('Pregunta', { exact: true }).fill(RENAMED_FIELD)
  await waitSaved(page)
  await publish(page)

  await page.goto(consultationUrl)
  await expect(page.getByText(NEW_FIELD, { exact: true })).toBeVisible()
  await expect(page.getByText(RENAMED_FIELD)).toHaveCount(0)
})

test('the motivo change is in the bitácora, before → after', async ({ page }) => {
  expect(entryId).not.toBe('')
  await page.goto(`/administracion/bitacora?entityId=${entryId}`)
  // The entry has several edits (motivo, start, finish): open them all and find the motivo change.
  const edits = page.getByRole('row').filter({ hasText: 'Edición' }).filter({ hasText: 'Turno' })
  await expect(edits.first()).toBeVisible()
  for (const edit of await edits.all()) await edit.getByText('Ver cambios').click()
  const change = page.getByRole('row', { name: /^Motivos/ })
  await expect(change.getByRole('cell').nth(0)).toHaveText('Consulta')
  await expect(change.getByRole('cell').nth(1)).toHaveText('Consulta, Vacunas')
})

test('the bitácora reads a renamed question with the label it was answered with', async ({ page }) => {
  expect(consultationUrl).not.toBe('')
  const consultationId = consultationUrl.split('/').pop()
  await page.goto(`/administracion/bitacora?entityId=${consultationId}`)
  const rows = page.getByRole('row').filter({ hasText: 'Consulta' }).filter({ has: page.getByText(/^Ver cambios/) })
  await expect(rows.first()).toBeVisible()
  for (const row of await rows.all()) await row.getByText(/^Ver cambios/).click()
  // Answered before the rename (test above): the bitácora keeps «NEW_FIELD», never the new label.
  await expect(page.getByRole('row', { name: new RegExp(`^${NEW_FIELD} \\(formulario\\)`) }).first()).toBeVisible()
  await expect(page.getByText(RENAMED_FIELD)).toHaveCount(0)
})
