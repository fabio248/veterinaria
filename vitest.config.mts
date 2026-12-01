import { fileURLToPath } from 'node:url'

import { configDefaults, defineConfig } from 'vitest/config'

/**
 * Default (unit) test configuration, used by `npm test`. It never reaches a
 * real database:
 * - Suites that need PostgreSQL are excluded: `*.db.test.ts` (audit log,
 *   run them with an explicit, guarded configuration) and `*.clinical-db.ts`
 *   (`npm run test:clinical-db`).
 * - No `.env` file is loaded: no `dotenv/config` setup file, and `envDir:
 *   false` so Vite loads none either.
 * - DATABASE_URL is forced to an unreachable placeholder (port 1, a database
 *   that doesn't exist). Vitest builds each worker's environment as
 *   `{ ...process.env, ...config.env }`, so this value replaces any inherited
 *   DATABASE_URL before the worker starts; src/test/unit.setup.ts then aborts
 *   if it is anything else and removes PG* variables, and Vitest runs setup
 *   files before importing each test file.
 * - `server-only` resolves to a test stub so server modules can be imported.
 */
export const UNIT_TEST_DATABASE_URL = 'postgresql://unit_test:unit_test@127.0.0.1:1/no_database_for_unit_tests'

export default defineConfig({
  envDir: false,
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./src/test/server-only.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'prisma/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '**/*.db.test.ts', '**/*.clinical-db.ts'],
    env: { DATABASE_URL: UNIT_TEST_DATABASE_URL },
    setupFiles: ['./src/test/unit.setup.ts'],
  },
})
