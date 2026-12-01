import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import { assertClinicalTestDatabase, readClinicalTestEnv } from "./src/test/clinical-db-env";

/**
 * Audit-log integration tests (`*.db.test.ts`), run with `npm run test:db`.
 * Separate from vitest.config.mts (which excludes them) and from
 * vitest.clinical.config.mts (`*.clinical-db.ts`); neither file is changed.
 *
 * They only ever run against the isolated 127.0.0.1:5433/veterinaria_test,
 * reusing the clinical guard (src/test/clinical-db-env.ts):
 *   1. Here, while the config loads: `.env.test` must exist, define
 *      DATABASE_URL, set no PG* connection variables and point exactly at
 *      veterinaria_test, or Vitest stops before any worker starts. No other
 *      .env is read: `envDir: false` (Vite loads none) and no `dotenv/config`.
 *   2. Only the validated DATABASE_URL is passed to the workers. Vitest builds
 *      each worker's environment as `{ ...process.env, ...config.env }`, so it
 *      replaces any inherited DATABASE_URL.
 *   3. src/test/clinical-db.setup.ts re-loads `.env.test` in the worker
 *      (overriding the environment, dropping PG* connection variables) and
 *      re-checks it.
 *   4. src/test/db-identity.setup.ts drops every remaining PG* variable,
 *      re-checks DATABASE_URL and asks the server, over a read-only session,
 *      for `current_database()`; anything but veterinaria_test aborts.
 * Setup files run in order, before each test file is imported, so no test
 * module (or Prisma) loads until all checks pass. Errors show host, port and
 * database only, never credentials.
 */
const clinicalEnv = readClinicalTestEnv(fileURLToPath(new URL("./.env.test", import.meta.url)));
const testDatabaseUrl = clinicalEnv.DATABASE_URL;
// readClinicalTestEnv already checks it; repeated so this config fails closed on its own.
assertClinicalTestDatabase(testDatabaseUrl);

export default defineConfig({
  envDir: false,
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts"],
    exclude: [...configDefaults.exclude],
    env: { DATABASE_URL: testDatabaseUrl },
    // Order matters: the environment is loaded and validated before the identity check.
    // `sequence.setupFiles: "list"` makes Vitest await them one by one in this order
    // (its default, "parallel", imports them concurrently).
    setupFiles: ["./src/test/clinical-db.setup.ts", "./src/test/db-identity.setup.ts"],
    // One database: one file at a time, and the tests of a file one after another.
    fileParallelism: false,
    sequence: { concurrent: false, setupFiles: "list" },
  },
});
