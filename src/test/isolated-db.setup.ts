/**
 * Setup file of the isolated PostgreSQL suites. Vitest runs it in the worker
 * before importing each test file (so before any test module or Prisma loads).
 *
 * It forgets any previous authorization, drops PG* variables, refuses the
 * native pg client, and repeats the full verification of
 * src/test/test-db-identity.ts, including "the run lock is held by this run's
 * global setup". Only then does it record the authorization that
 * src/test/test-db-guard.ts requires; any failure throws and Vitest imports no
 * test file.
 */
import { fileURLToPath } from "node:url";
import { clearIsolatedAuthorization, recordIsolatedAuthorization } from "./test-db-guard";
import { dropPgVariables, realGuardDeps, verifyIsolatedDatabase } from "./test-db-identity";

const REPOSITORY_ROOT = fileURLToPath(new URL("../../", import.meta.url));

clearIsolatedAuthorization();
dropPgVariables();
const deps = await realGuardDeps(REPOSITORY_ROOT);
const authorization = await verifyIsolatedDatabase(deps, { requireLock: true });
// The URL the workers use must be exactly the verified one.
process.env.DATABASE_URL = authorization.databaseUrl;
process.env.TEST_DB_PROFILE = "isolated";
recordIsolatedAuthorization({
  profile: "isolated",
  runId: authorization.runId,
  database: authorization.database,
  systemIdentifier: authorization.systemIdentifier,
});
