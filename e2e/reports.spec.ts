import { randomUUID } from 'node:crypto'

import { expect, test, type Browser, type Download, type Page } from '@playwright/test'

import { pdfText } from '../src/test/pdf-text'
import { ensureReceptionUser, RECEPTION } from './support/reception-user'

import 'dotenv/config'

// PDF reports, end to end: each button downloads a real PDF with its key text, and the server
// leaves out what the user may not read. The steps share one patient (with a consultation), so they
// run serially in each project.

test.describe.configure({ mode: 'serial' })

/** Letters only: search text with digits is not used as a pet name. */
const PET = `Informe ${Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')}`
const COMPLAINT = 'Tos seca desde hace tres días'
const DRAFT_COMPLAINT = 'Borrador sin cerrar'

let patientId = ''
let consultationId = ''
let draftConsultationId = ''

/** The download as lowercased text with collapsed whitespace (labels are drawn in uppercase). */
async function readPdf(download: Download) {
  const chunks: Buffer[] = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
  const bytes = Buffer.concat(chunks)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  return { name: download.suggestedFilename(), text: pdfText(bytes).replace(/\s+/g, ' ').toLowerCase() }
}

async function download(page: Page, button: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
  return readPdf(file)
}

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

/**
 * An arrival for today (a new patient, or `existing` again), «Iniciar atención», and the visit's
 * draft opened.
 */
async function startVisit(page: Page, pet: string, existing?: string) {
  const created = existing
    ? await page.request.post('/api/arrivals', { data: { clientRequestId: randomUUID(), patientId: existing, allowDuplicate: true, reasons: ['CONSULTATION'] } })
    : await page.request.post('/api/arrivals/new-patient', {
        data: {
          clientRequestId: randomUUID(),
          confirmNotDuplicate: true,
          owner: { newPerson: { firstNames: 'Prueba', lastNames: 'Informes', phone: '71234567' } },
          patient: { fileNumber: null, name: pet, species: 'DOG', sex: 'FEMALE' },
        },
      })
  expect(created.ok()).toBe(true)
  const { entry } = (await created.json()) as { entry: { id: string; patient: { id: string } } }
  const started = await page.request.post(`/api/queue/entries/${entry.id}/start`, { data: {} })
  expect(started.ok()).toBe(true)
  const { href } = (await started.json()) as { href: string }
  await page.goto(href)
  await page.getByRole('link', { name: 'Continuar borrador' }).click()
  await expect(page).toHaveURL(/\/consultas\/[^/]+\/editar$/)
  return { patientId: entry.patient.id, consultationId: new URL(page.url()).pathname.split('/')[2] }
}

test.beforeAll(async ({ browser }, testInfo) => {
  const suffix = testInfo.project.name === 'phone' ? 'movil' : 'escritorio'
  const context = await browser.newContext({ storageState: 'playwright/.auth/admin.json', baseURL: testInfo.project.use.baseURL })
  const page = await context.newPage()

  // A closed consultation, through the real flow: arrival, «Iniciar atención», SOAP, «Marcar como atendido».
  const closed = await startVisit(page, `${PET} ${suffix}`)
  patientId = closed.patientId
  consultationId = closed.consultationId
  await page.getByLabel('Motivo de consulta').fill(COMPLAINT)
  await page.getByLabel('A — Diagnóstico').fill('Traqueítis leve')
  await page.getByLabel('P — Plan').fill('Jarabe y control en una semana')
  await page.getByRole('button', { name: 'Marcar como atendido' }).click()
  await expect(page).toHaveURL(/\/cola$/)

  // The same patient comes back: this visit's consultation stays a draft, so it is neither printed
  // nor in the expediente.
  const draft = await startVisit(page, '', patientId)
  draftConsultationId = draft.consultationId
  await page.getByLabel('Motivo de consulta').fill(DRAFT_COMPLAINT)
  await expect(page.getByText(/Borrador guardado a las/)).toBeVisible()
  await context.close()
  await ensureReceptionUser()
})

test('«Descargar expediente (PDF)»: patient, owner phone in full and the closed consultations', async ({ page }) => {
  await page.goto(`/pacientes/${patientId}`)
  const pdf = await download(page, 'Descargar expediente (PDF)')
  expect(pdf.name).toMatch(/^expediente-[\w-]+\.pdf$/)
  for (const expected of ['expediente del paciente', PET.toLowerCase(), 'prueba informes', '7123-4567', 'datos adicionales del paciente', 'historial clínico', '1 consulta cerrada', COMPLAINT.toLowerCase(), 'traqueítis leve', 'página 1 de']) {
    expect(pdf.text).toContain(expected)
  }
  expect(pdf.text).not.toContain(DRAFT_COMPLAINT.toLowerCase())
  expect(pdf.text).not.toContain('solo lectura')
})

test('«Imprimir consulta»: the consultation with its patient and the signature line', async ({ page }) => {
  await page.goto(`/consultas/${consultationId}`)
  const pdf = await download(page, 'Imprimir consulta')
  expect(pdf.name).toMatch(/^consulta-[\w-]+\.pdf$/)
  for (const expected of ['consulta clínica', PET.toLowerCase(), COMPLAINT.toLowerCase(), 'signos vitales', 'firma y sello del médico veterinario responsable']) {
    expect(pdf.text).toContain(expected)
  }
  expect(pdf.text).not.toContain('solo lectura')
})

test('a draft has no «Imprimir consulta», and the report route refuses it', async ({ page }) => {
  await page.goto(`/consultas/${draftConsultationId}`)
  await expect(page.getByText('Borrador').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Imprimir consulta' })).toHaveCount(0)
  const refused = await page.request.get(`/api/reports/consultations/${draftConsultationId}`)
  expect(refused.status()).toBe(409)
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('CONSULTATION_NOT_CLOSED')
})

test('bitácora «Descargar PDF»: the filters on screen and their rows', async ({ page }) => {
  await page.goto('/administracion/bitacora?entityType=Patient')
  const pdf = await download(page, 'Descargar PDF')
  expect(pdf.name).toMatch(/^bitacora-\d{4}-\d{2}-\d{2}\.pdf$/)
  for (const expected of ['bitácora', 'filtros', 'paciente', 'creación', PET.toLowerCase()]) {
    expect(pdf.text).toContain(expected)
  }
  // Only the filtered type: no consultation rows.
  expect(pdf.text).not.toContain('consulta clínica ·')
})

test('cola «Resumen del día (PDF)»: totals and today’s patients', async ({ page }) => {
  await page.goto('/cola')
  const pdf = await download(page, 'Resumen del día (PDF)')
  expect(pdf.name).toMatch(/^atenciones-\d{4}-\d{2}-\d{2}\.pdf$/)
  for (const expected of ['atenciones del día', 'turnos del día', 'en atención', PET.toLowerCase(), 'prueba informes', '7123-4567']) {
    expect(pdf.text).toContain(expected)
  }
})

test('recepción: the expediente without the clinical history; no clinical or audit report', async ({ browser }) => {
  const reception = await signIn(browser, RECEPTION.email, RECEPTION.password)
  await reception.page.goto(`/pacientes/${patientId}`)
  const pdf = await download(reception.page, 'Descargar expediente (PDF)')
  expect(pdf.text).toContain('el historial clínico no se incluye')
  expect(pdf.text).not.toContain(COMPLAINT.toLowerCase())

  // The routes check the permission themselves, whatever the UI shows.
  expect((await reception.page.request.get(`/api/reports/consultations/${consultationId}`)).status()).toBe(403)
  expect((await reception.page.request.post('/api/reports/audit-log', { data: {} })).status()).toBe(403)
  await reception.context.close()
})
