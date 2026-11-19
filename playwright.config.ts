import { defineConfig, devices } from '@playwright/test'

const PORT = 3100

const STORAGE_STATE = 'playwright/.auth/admin.json'

/**
 * E2E against a dev server and the local database. Expects the demo seed
 * (`npm run db:reset && npm run db:seed`); the setup project signs in once as
 * the seeded admin (SEED_ADMIN_* in .env) and the specs reuse that session.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // The dev server compiles routes on first hit; parallel workers make that slow.
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'phone', use: { ...devices['Pixel 7'], storageState: STORAGE_STATE }, dependencies: ['setup'] },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE }, dependencies: ['setup'] },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/iniciar-sesion`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
