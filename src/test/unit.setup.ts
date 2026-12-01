/**
 * Setup of the default (unit) test configuration (vitest.config.mts). Vitest
 * runs it before importing each test file, so it acts before any module under
 * test could open a connection.
 *
 * - Aborts unless DATABASE_URL is exactly the unreachable placeholder set by
 *   vitest.config.mts. Any other value (a real database, mydb, veterinaria_test
 *   or anything unexpected) is refused; the value is never printed.
 * - Removes every PG* variable (PGHOST, PGPORT, PGDATABASE, PGUSER,
 *   PGPASSWORD, PGSERVICE…), which node-postgres could otherwise use to
 *   redirect or complete a connection.
 * - Opens no connection itself.
 */

/** Must match UNIT_TEST_DATABASE_URL in vitest.config.mts (src/test/unit-config.test.ts checks it). */
const UNIT_TEST_DATABASE_URL = "postgresql://unit_test:unit_test@127.0.0.1:1/no_database_for_unit_tests";

if (process.env.DATABASE_URL !== UNIT_TEST_DATABASE_URL) {
  throw new Error(
    "Unit tests must run with the placeholder DATABASE_URL from vitest.config.mts, never a real database. " +
      "Aborting before any test file is imported. Use the dedicated, guarded configurations for database suites.",
  );
}

for (const key of Object.keys(process.env)) {
  if (/^PG/i.test(key)) delete process.env[key];
}
