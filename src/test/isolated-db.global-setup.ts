/**
 * Vitest global setup of the isolated PostgreSQL suites
 * (vitest.db.isolated.config.mts, vitest.clinical.isolated.config.mts).
 *
 * Runs once, in Vitest's main process, before any worker starts:
 *   1-8. full verification (profile, destination, manifest, container
 *        provenance, read-only identity and marker; src/test/test-db-identity.ts)
 *   9.   takes the session-level run lock on a DEDICATED connection that stays
 *        open until the teardown, so the lock lives exactly as long as the run.
 *        If Vitest's main process dies, the session closes and PostgreSQL
 *        releases the lock.
 * Workers then re-verify everything and require that this session holds the
 * lock (src/test/isolated-db.setup.ts) before any test file is imported.
 */
import { fileURLToPath } from "node:url";
import { acquireRunLock, dropPgVariables, realGuardDeps, verifyIsolatedDatabase } from "./test-db-identity";
import { TestDbGuardError } from "./test-db-profile";

const REPOSITORY_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export default async function setup(): Promise<() => Promise<void>> {
  dropPgVariables();
  const deps = await realGuardDeps(REPOSITORY_ROOT);
  const authorization = await verifyIsolatedDatabase(deps, { requireLock: false });
  const lock = await acquireRunLock(deps, authorization);
  return async () => {
    const lostDuringRun = lock.lost();
    await lock.release();
    if (lostDuringRun) {
      throw new TestDbGuardError("The run lock session failed during the run; results may not be isolated. Treat this run as failed.");
    }
  };
}
