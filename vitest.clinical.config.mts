import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { readClinicalTestEnv } from "./src/test/clinical-db-env";

/**
 * Clinical integration tests (`*.clinical-db.ts`), run with
 * `npm run test:clinical-db`. Separate from vitest.config.mts on purpose:
 * the default suite and its `.env` are left untouched, and these files never
 * match its `*.test.ts` pattern.
 *
 * Guard, in three layers (see src/test/clinical-db-env.ts):
 *   1. Here, while the config loads: `.env.test` must exist and point at
 *      127.0.0.1:5433/veterinaria_test, or Vitest stops before any worker
 *      starts. Its values are passed to the workers through `test.env`.
 *   2. The setup file re-loads `.env.test` in each worker (overriding the
 *      inherited environment and dropping PG* variables) and re-checks.
 *   3. Each test file checks DATABASE_URL again before importing Prisma, and
 *      asks the server which database it is connected to.
 */
const clinicalEnv = readClinicalTestEnv(fileURLToPath(new URL("./.env.test", import.meta.url)));

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    env: clinicalEnv,
    setupFiles: ["./src/test/clinical-db.setup.ts"],
    include: ["src/**/*.clinical-db.ts"],
    // One database: one file at a time, and the tests of a file one after another
    // (each test runs in its own rolled-back transaction; see src/test/prisma-test-transaction.ts).
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
