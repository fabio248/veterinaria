import { expect, test } from '@playwright/test'

// «Expedientes»: the arrival search, but a pet opens its expediente. Two clicks to any record.
test('finds a patient from the menu and opens its expediente', async ({ page, isMobile }) => {
  await page.goto('/cola')
  // Desktop: sidebar; phones: a bottom tab (it fits next to «Más»).
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Expedientes' }).click()

  await expect(page).toHaveURL(/\/expedientes$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Expedientes' })).toBeVisible()
  const search = page.getByRole('searchbox')
  if (!isMobile) await expect(search).toBeFocused()
  // No arrival actions here.
  await expect(page.getByRole('link', { name: 'Registrar nuevo paciente' })).toHaveCount(0)

  await search.fill('copito')
  await page.getByRole('main').getByRole('link', { name: /Copito/ }).first().click()

  await expect(page).toHaveURL(/\/pacientes\/[^/]+$/)
  await expect(page.getByRole('heading', { name: /Copito/ }).first()).toBeVisible()
  await expect(page.getByText('Última consulta')).toBeVisible()
})
