import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * UI component tests (`*.ui.test.tsx`, React Testing Library + jsdom), run with
 * `npm run test:ui`. Separate from vitest.config.mts (node, `*.test.ts`) and
 * vitest.clinical.config.mts (veterinaria_test, `*.clinical-db.ts`): none of
 * the three patterns overlap.
 *
 * No database, by construction:
 * - `envDir: false`: Vite loads no .env / .env.local / .env.test file, and
 *   there is no `dotenv/config` setup file (unlike vitest.config.mts).
 * - DATABASE_URL is forced to an unreachable placeholder (port 1, a database
 *   that doesn't exist); src/test/ui.setup.ts aborts if it is anything else
 *   and removes the PG* variables node-postgres could fall back to.
 * Components under test must not import Prisma or server-only modules anyway.
 */
export const UI_TEST_DATABASE_URL = "postgresql://ui-tests:unused@127.0.0.1:1/no_database_for_ui_tests";

export default defineConfig({
  envDir: false,
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.ui.test.tsx"],
    setupFiles: ["./src/test/ui.setup.ts"],
    env: { DATABASE_URL: UI_TEST_DATABASE_URL },
    // Compile SCSS modules so a broken stylesheet fails the test run; class
    // names stay readable (no hashing) for debugging.
    css: { include: [/\.module\.scss$/], modules: { classNameStrategy: "non-scoped" } },
  },
});
