import { expect, test } from '@playwright/test'

// Focus and dismissal that depend on real browser behaviour (native popover, modal <dialog>),
// which jsdom doesn't implement. The consultation test writes a draft to the local database.

test('closes the account menu when its link is clicked', async ({ page }) => {
  // Opened from the keyboard: in the sidebar, the dev server's own badge sits over the avatar.
  const avatar = page.locator('button[popovertarget="shell-account-menu"]:visible').first()
  await page.goto('/cola')
  await avatar.press('Enter')
  const menu = page.locator('#shell-account-menu')
  await expect(menu).toBeVisible()

  await menu.getByRole('link', { name: 'Cambiar contraseña' }).click()
  await expect(page).toHaveURL(/\/cuenta\/contrasena$/)
  await expect(menu).toBeHidden()

  // Also when the link points at the page already open (no navigation happens).
  await avatar.press('Enter')
  await expect(menu).toBeVisible()
  await menu.getByRole('link', { name: 'Cambiar contraseña' }).click()
  await expect(menu).toBeHidden()
})

test('opens «Cerrar consulta» as a modal on the safe choice and returns focus on cancel', async ({ page, request }) => {
  const search = await request.post('/api/arrival/search', { data: { q: 'toby' } })
  const { patients } = (await search.json()) as { patients: { id: string }[] }
  await page.goto(`/consultas/paciente/${patients[0].id}/nueva`)
  await page.locator('textarea').first().fill('Borrador de prueba e2e')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await page.waitForURL(/\/consultas\/[0-9a-f-]{36}$/)
  await page.goto(`${page.url()}/editar`)

  const trigger = page.getByRole('button', { name: 'Cerrar consulta' })
  const dialog = page.getByRole('dialog')
  const safeChoice = dialog.getByRole('button', { name: /^(Cancelar|Volver al formulario)$/ })

  await trigger.click()
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true)
  await expect(safeChoice).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await safeChoice.click()
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})
