import { defineConfig, devices } from '@playwright/test'

const PORT = 3100

/**
 * E2E against a dev server and the local database. Expects the demo seed
 * (`npm run db:reset && npm run db:seed`) and AUTH_DEV_STUB=true.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/llegada`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
