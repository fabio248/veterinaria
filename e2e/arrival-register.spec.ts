import { expect, test } from '@playwright/test'

// These tests write to the local database: each run registers new arrivals and patients.

/** Letters only: search text with digits is not used as a pet name. */
function uniquePetName() {
  const letters = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26)))
  return `Prueba ${letters.join('')}`
}

test('adds an existing patient to the queue and can undo it', async ({ page }) => {
  await page.goto('/llegada')
  await page.getByRole('searchbox').fill('copito')
  await page.getByRole('main').getByRole('link', { name: /Copito/ }).first().click()

  await expect(page.getByRole('heading', { name: 'Agregar a la cola' })).toBeVisible()
  await page.getByText('Vacunas').click()
  await page.getByRole('button', { name: /^Agregar/ }).click()

  await expect(page).toHaveURL(/\/llegada\/turno\//)
  await expect(page.getByText('Copito está en la cola')).toBeVisible()
  await expect(page.getByText(/Dile a la persona: turno \d+/)).toBeVisible()

  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByText(/Turno \d+ cancelado\./)).toBeVisible()
  await page.getByRole('button', { name: 'Restaurar' }).click()
  await expect(page.getByText(/Turno \d+ restaurado\./)).toBeVisible()
})

test('warns before queueing the same pet twice', async ({ page }) => {
  const openToby = async () => {
    await page.goto('/llegada')
    await page.getByRole('searchbox').fill('toby')
    await page.getByRole('main').getByRole('link', { name: /Toby/ }).first().click()
    await expect(page.getByRole('heading', { name: 'Agregar a la cola' })).toBeVisible()
  }
  const warning = page.getByText('Toby ya está en la cola')

  // Toby is only used here: other tests queue and cancel Copito in parallel.
  await openToby()
  if (!(await warning.isVisible())) {
    await page.getByRole('button', { name: /^Agregar/ }).click()
    await expect(page).toHaveURL(/\/llegada\/turno\//)
    await openToby()
  }

  await expect(warning).toBeVisible()
  await expect(page.getByRole('button', { name: 'Agregar otra vez' })).toBeVisible()
})

test('registers a new patient with the suggested file number', async ({ page }) => {
  const petName = uniquePetName()
  await page.goto('/llegada')
  await page.getByRole('searchbox').fill(petName)
  await page.getByRole('link', { name: 'Registrar nuevo paciente' }).click()

  // «Sugerido» appears once the form has hydrated and fetched the next number.
  await expect(page.getByText('Sugerido')).toBeVisible()
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(petName)

  // Three steps (Mascota, Propietario, Hoy): «Siguiente» checks only the step on screen.
  const next = page.getByRole('button', { name: /^Siguiente/ })
  await next.click()
  await expect(page.getByText('Faltan 2 datos')).toBeVisible()

  await page.getByText('Felino').click()
  await page.getByText('Hembra').click()
  await next.click()
  await expect(page.getByRole('heading', { name: 'Propietario', exact: true })).toBeVisible()
  await next.click()
  await expect(page.getByText('Faltan 2 datos')).toBeVisible()

  await page.getByLabel('Nombres').fill('Prueba')
  await page.getByLabel('Apellidos').fill('Automática')
  await next.click()
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()

  await expect(page).toHaveURL(/\/llegada\/turno\//)
  await expect(page.getByText(`${petName} está en la cola`)).toBeVisible()
  await expect(page.getByText(/Expediente \d{4}-\d+ \(nuevo\)/)).toBeVisible()
})

test('rejects a hand-typed file number that is taken', async ({ page }) => {
  await page.goto('/llegada/nuevo')
  await page.getByLabel('Nº de expediente').fill('a-123')
  await page.getByLabel('Nº de expediente').blur()

  await expect(page.getByText(/El nº A-123 ya es de Canela/)).toBeVisible()
  await page.getByRole('button', { name: /Usar sugerido/ }).click()
  await expect(page.getByText('Sugerido')).toBeVisible()
})
