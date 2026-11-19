import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./src/test/server-only.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    // Loads DATABASE_URL for the *.db.test.ts integration tests.
    setupFiles: ['dotenv/config'],
    include: ['src/**/*.test.ts', 'prisma/**/*.test.ts'],
  },
})
