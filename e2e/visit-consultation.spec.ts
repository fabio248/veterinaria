import { expect, test, type Page } from '@playwright/test'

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
