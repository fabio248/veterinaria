import { expect, test } from '@playwright/test'

// The desktop sidebar is `position: sticky`; it must stay in view while a long page scrolls
// (regression: `overflow-x: hidden` on html and body made <body> the sticky container).
test('the sidebar stays in view after scrolling a long page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones use the bottom tab bar, not the sidebar')
  await page.goto('/administracion/formularios/consulta')
  await expect(page.getByRole('heading', { name: 'Formulario «Consulta»' })).toBeVisible()

  const sidebar = page.getByRole('navigation', { name: 'Navegación principal' })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)

  const box = await sidebar.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y).toBeLessThan(page.viewportSize()!.height)
  await expect(sidebar.getByRole('link', { name: 'Llegada', exact: true })).toBeInViewport()
})
