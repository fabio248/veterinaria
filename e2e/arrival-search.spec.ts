import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/llegada')
})

test('finds the five «Canela» and tells them apart', async ({ page }) => {
  await page.getByRole('searchbox').fill('canela')

  await expect(page.getByText('Hay 5 «Canela»')).toBeVisible()
  const rows = page.getByRole('link', { name: /Canela/ })
  await expect(rows).toHaveCount(5)
  await expect(page.getByText('María Elena López Hernández')).toBeVisible()
  await expect(page.getByText('••••-5512')).toBeVisible()
})

test('ranks pet + owner surname first, despite a typo', async ({ page }) => {
  await page.getByRole('searchbox').fill('chelita martines')

  const first = page.getByRole('main').getByRole('listitem').first()
  await expect(first).toContainText('Sonia Magdalena Martínez')
  await expect(first).toContainText('Coincide: nombre de la mascota y propietario')
})

test('finds by phone and masks it', async ({ page }) => {
  // Óscar Landaverde's phone: no other test registers pets for him.
  await page.getByRole('searchbox').fill('7678-9012')

  await expect(page.getByText('Buscando por número · 2 resultados')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: /Rocky/ })).toBeVisible()
  await expect(page.getByText('••••-9012').first()).toBeVisible()
  await expect(page.getByText('Coincide: teléfono').first()).toBeVisible()
})

test('offers to register when nothing matches', async ({ page }) => {
  await page.getByRole('searchbox').fill('zzzz')

  await expect(page.getByText('No encontramos «zzzz».')).toBeVisible()
  await page.getByRole('link', { name: 'Registrar nuevo paciente' }).click()
  await expect(page).toHaveURL(/\/llegada\/nuevo$/)
})

test('explains when there is no connection', async ({ page, context }) => {
  await context.setOffline(true)
  await page.getByRole('searchbox').fill('canela')

  await expect(page.getByText('Sin conexión. Para buscar necesitas señal')).toBeVisible()
  await expect(page.getByText(/No encontramos/)).toHaveCount(0)
})
