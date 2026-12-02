import { expect, test as setup } from '@playwright/test'

import 'dotenv/config'

const STORAGE_STATE = 'playwright/.auth/admin.json'

/** Signs in once as the seeded dev admin (SEED_ADMIN_* in .env); every spec reuses the session. */
setup('sign in as the dev admin', async ({ page }) => {
  const email = process.env.SEED_ADMIN_EMAIL
  const password = process.env.SEED_ADMIN_PASSWORD
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (see .env.example) and run the seed')

  await page.goto('/iniciar-sesion')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/llegada$/)
  await page.context().storageState({ path: STORAGE_STATE })
})
