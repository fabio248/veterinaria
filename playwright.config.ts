import { defineConfig, devices } from '@playwright/test'

/** `E2E_PORT` runs a second suite next to another one (each worktree its own port). */
const PORT = Number(process.env.E2E_PORT ?? 3100)

const STORAGE_STATE = 'playwright/.auth/admin.json'

/**
 * E2E against the local database. Expects the demo seed
 * (`npm run db:reset && npm run db:seed`); the setup project signs in once as
 * the seeded admin (SEED_ADMIN_* in .env) and the specs reuse that session.
 *
 * By default the app runs as a production build (`next build && next start`):
 * no on-demand compiling, so timings are stable. `E2E_DEV=1` uses `next dev`
 * instead (faster to start while writing a spec). See docs/testing.md.
 */
const DEV = process.env.E2E_DEV === '1'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Generous for the dev server (compiles routes on first hit) and slow shared machines.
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
    command: DEV ? `npx next dev -p ${PORT}` : `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/iniciar-sesion`,
    reuseExistingServer: true,
    // A cold production build takes a few minutes.
    timeout: DEV ? 120_000 : 600_000,
  },
})
