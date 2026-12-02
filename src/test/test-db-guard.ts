/**
 * Per-file guard of the PostgreSQL test files (`*.db.test.ts`, `*.clinical-db.ts`).
 * Pure: no connection, no Prisma. Each test file calls it BEFORE importing
 * `@/lib/prisma`, and checks the server-reported database right after its
 * first query.
 *
 * - legacy (TEST_DB_PROFILE unset or "legacy"): exactly the historical rule,
 *   assertClinicalTestDatabase → 127.0.0.1:5433/veterinaria_test.
 * - isolated: only if this worker's setup (src/test/isolated-db.setup.ts)
 *   completed the full verification and recorded an authorization; the URL
 *   must still be an allowed isolated target naming the authorized database.
 *   Setting TEST_DB_PROFILE=isolated without that authorization fails.
 * - anything else: error.
 */
import { assertClinicalTestDatabase, CLINICAL_TEST_DATABASE, describeDatabaseTarget } from "./clinical-db-env";
import { assertIsolatedTarget, isProtectedDatabase, parseTestDbProfile, TestDbGuardError } from "./test-db-profile";

export type TestDbAuthorization = { profile: "isolated"; runId: string; database: string; systemIdentifier: string };

const AUTHORIZATION_KEY = Symbol.for("veterinaria.itest.authorization");

type GlobalWithAuthorization = typeof globalThis & { [AUTHORIZATION_KEY]?: TestDbAuthorization };

/** Called only by the isolated setup, after the full verification passed. */
export function recordIsolatedAuthorization(authorization: TestDbAuthorization): void {
  (globalThis as GlobalWithAuthorization)[AUTHORIZATION_KEY] = Object.freeze({ ...authorization });
}

/** Removes any authorization left in this worker (the setup calls it before verifying). */
export function clearIsolatedAuthorization(): void {
  delete (globalThis as GlobalWithAuthorization)[AUTHORIZATION_KEY];
}

export function currentIsolatedAuthorization(): TestDbAuthorization | undefined {
  return (globalThis as GlobalWithAuthorization)[AUTHORIZATION_KEY];
}

/**
 * Checks DATABASE_URL for the active profile and returns the database name the
 * server must report. Throws (before any connection) on any mismatch.
 */
export function assertTestDatabaseUrl(url: string | undefined, env: Record<string, string | undefined> = process.env): string {
  const rawProfile = env.TEST_DB_PROFILE;
  const profile = rawProfile === undefined ? "legacy" : parseTestDbProfile(rawProfile, "the environment");
  if (profile === "legacy") {
    assertClinicalTestDatabase(url);
    return CLINICAL_TEST_DATABASE;
  }
  const authorization = currentIsolatedAuthorization();
  if (!authorization) {
    throw new TestDbGuardError("TEST_DB_PROFILE=isolated but this worker has no verified authorization (the isolated setup didn't run). Aborting before Prisma is loaded.");
  }
  const target = assertIsolatedTarget(url);
  if (target.database !== authorization.database) {
    throw new TestDbGuardError(`DATABASE_URL (${describeDatabaseTarget(url)}) doesn't name the authorized database "${authorization.database}". Aborting.`);
  }
  return authorization.database;
}

/** Compares the database reported by the server (first query of the file) with the expected one. */
export function assertServerDatabase(reported: string | undefined, expected: string): void {
  if (reported === undefined || reported !== expected || (expected !== CLINICAL_TEST_DATABASE && isProtectedDatabase(reported))) {
    throw new TestDbGuardError(`Connected to database "${String(reported)}", expected "${expected}". Aborting.`);
  }
}
