import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

// These tests write to the local database (new patients, deletions).

/** Letters only: search text with digits is not used as a pet name. */
function uniqueName(prefix: string) {
  const letters = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26)))
  return `${prefix} ${letters.join('')}`
}

async function fillNewPatient(page: Page, petName: string, owner: { first: string; last: string; phone?: string }) {
  await page.goto('/llegada/nuevo')
  await expect(page.getByText('Sugerido')).toBeVisible()
  await page.getByLabel('Nombre', { exact: true }).fill(petName)
  await page.getByText('Canino').click()
  await page.getByText('Macho', { exact: true }).click()
  // Three steps: Mascota → Propietario → Hoy, where «Guardar y agregar a la cola» is.
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  if (owner.phone) await page.getByLabel('Teléfono celular').fill(owner.phone)
  await page.getByLabel('Nombres').fill(owner.first)
  await page.getByLabel('Apellidos').fill(owner.last)
  await page.getByRole('button', { name: /^Siguiente/ }).click()
}

test('offers the existing owner when the phone is already registered', async ({ page }) => {
  await fillNewPatient(page, uniqueName('Rex'), { first: 'Otra', last: 'Persona', phone: '7123-5512' })
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()

  await expect(page.getByRole('heading', { name: '¿Es alguno de estos?' })).toBeVisible()
  // The panel takes focus when it appears, so the question is read out and isn't missed.
  await expect(page.getByRole('region', { name: '¿Es alguno de estos?' })).toBeFocused()
  await expect(page.getByText('Este teléfono ya es de María Elena López Hernández.')).toBeVisible()
  await page.getByRole('button', { name: 'Usar a María Elena López Hernández' }).click()

  // Choosing her shows the Propietario step with her in place of the typed owner.
  await expect(page.getByText('Propietario:')).toBeVisible()
  await page.getByRole('button', { name: /^Siguiente/ }).click()
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()
  await expect(page).toHaveURL(/\/llegada\/turno\//)
})

test('flags a pet that looks registered, and saves when told it is another one', async ({ page }) => {
  await fillNewPatient(page, 'Chelita', { first: 'Luis', last: `Guevara ${uniqueName('x').slice(2)}` })
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()

  await expect(page.getByText('Parece que esta mascota ya está registrada.')).toBeVisible()
  await page.getByRole('button', { name: 'No, es otra mascota · Guardar' }).click()
  await expect(page).toHaveURL(/\/llegada\/turno\//)
})

test('deletes a patient registered by mistake from the ticket, and undoes it', async ({ page }) => {
  const petName = uniqueName('Error')
  await fillNewPatient(page, petName, { first: 'Prueba', last: `Borrado ${randomUUID().slice(0, 4).replace(/\d/g, 'x')}` })
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()
  await expect(page).toHaveURL(/\/llegada\/turno\//)

  await page.getByRole('button', { name: 'Deshacer' }).click()
  await page.getByRole('button', { name: 'Quitar y eliminar el paciente (registro por error)' }).click()
  await expect(page.getByText(`${petName} eliminado del registro.`)).toBeVisible()

  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByText(/Turno \d+ restaurado\./)).toBeVisible()
})

test('changes the file number from the expediente', async ({ page }) => {
  const petName = uniqueName('Num')
  await fillNewPatient(page, petName, { first: 'Prueba', last: 'Expediente' })
  await page.getByRole('button', { name: 'Guardar y agregar a la cola' }).click()
  await expect(page).toHaveURL(/\/llegada\/turno\//)

  await page.getByRole('link', { name: 'Ver la cola' }).click()
  await page.getByRole('button', { name: new RegExp(`, ${petName}$`) }).click()
  await page.getByRole('link', { name: 'Ver expediente' }).click()

  const paper = `P-${uniqueName('').trim().toUpperCase()}`
  await page.getByRole('button', { name: 'Cambiar nº' }).click()
  await page.getByLabel('Nº de expediente').fill(paper.toLowerCase())
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText(`Nº de expediente cambiado a ${paper}.`)).toBeVisible()
})
