/**
 * Second setup file of vitest.db.config.mts, after src/test/clinical-db.setup.ts
 * has loaded and validated `.env.test` (`sequence.setupFiles: "list"` runs them
 * one after the other). Vitest runs it before importing each `*.db.test.ts`
 * file, so before any test module or Prisma is loaded.
 *
 * - Removes every PG* variable (PGUSER, PGPASSWORD, PGPASSFILE, PGSSLMODE,
 *   PGOPTIONS…), which node-postgres would otherwise use to complete or alter
 *   the connection. The connection comes from DATABASE_URL only.
 * - Re-checks DATABASE_URL with the clinical guard (127.0.0.1:5433/
 *   veterinaria_test, no query parameters but `schema`, so the URL can't
 *   override the session options below) and requires an explicit, non-empty
 *   user and password in it: pg 8.22 otherwise falls back to the OS user name
 *   and to the pgpass file, credentials this suite doesn't control.
 * - Refuses NODE_PG_FORCE_NATIVE, which makes `pg` load its libpq-based client
 *   at import time instead of the JavaScript one whose connection, timeout and
 *   close behavior was reviewed. `pg` is imported only after this check, and
 *   the client is checked to expose the JavaScript transport.
 * - Asks the server which database it is: connects with
 *   `default_transaction_read_only=on`, runs a single SELECT, and requires
 *   `current_database()` to be exactly veterinaria_test and the session to be
 *   read-only. No writes, migrations or seeds.
 * - Always closes the connection: `client.end()` first; if that doesn't finish
 *   in time, the socket is destroyed and the setup still fails. Any failure
 *   throws, so Vitest imports no test file. Errors never include credentials,
 *   the connection string or driver messages.
 *
 * Imports no application code and doesn't initialize Prisma.
 */
import type { Client } from "pg";
import { assertClinicalTestDatabase, CLINICAL_TEST_TARGET, describeDatabaseTarget } from "./clinical-db-env";

const EXPECTED_DATABASE = CLINICAL_TEST_TARGET.database; // "veterinaria_test"
const TIMEOUT_MS = 10_000;
const CLOSE_TIMEOUT_MS = 2_000;
const ABORT = "Aborting before any test file is imported.";

for (const key of Object.keys(process.env)) {
  if (/^PG/i.test(key)) delete process.env[key];
}

const url = process.env.DATABASE_URL;
assertClinicalTestDatabase(url);
const target = describeDatabaseTarget(url);

// Explicit credentials only (checked for presence; never printed). The URL already parsed above.
const credentials = new URL(url as string);
if (!credentials.username || !credentials.password) {
  throw new Error(
    `Database identity check: DATABASE_URL for ${target} must include an explicit user and password; ` +
      `refusing to fall back to the OS user or a pgpass file. ${ABORT}`,
  );
}

// Must be checked before `pg` is imported: lib/index.js reads it at load time.
if (process.env.NODE_PG_FORCE_NATIVE !== undefined) {
  throw new Error(`Database identity check: NODE_PG_FORCE_NATIVE is set; only the JavaScript pg client is supported. ${ABORT}`);
}

const { default: pg } = await import("pg");

/** Error code only: driver messages are not echoed, so nothing sensitive can leak. */
function describeError(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? `error code ${code}` : "connection or query failed";
}

/**
 * Closes `client`. Returns null once the connection is closed, or a description
 * of the problem; never throws, never leaves a timer behind. In pg 8.22
 * `client.end()` resolves when the socket emits "close" (immediately if it never
 * connected or already ended) and never rejects. If it takes longer than
 * CLOSE_TIMEOUT_MS, the socket (`client.connection.stream`, a net.Socket) is
 * destroyed, which also makes the pending end() resolve, and the close is still
 * reported as a failure.
 */
async function close(client: Client): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), CLOSE_TIMEOUT_MS);
  });
  const ended = client.end().then(
    () => "ended" as const,
    (error: unknown) => ({ error }),
  );
  try {
    const outcome = await Promise.race([ended, timedOut]);
    if (outcome === "ended") return null;
    if (outcome !== "timeout") return `closing failed (${describeError(outcome.error)})`;
  } finally {
    clearTimeout(timer);
  }

  const socket = client.connection.stream;
  socket.destroy();
  return socket.destroyed
    ? `the connection didn't close within ${CLOSE_TIMEOUT_MS} ms; its socket was destroyed`
    : `the connection didn't close within ${CLOSE_TIMEOUT_MS} ms and its socket couldn't be destroyed`;
}

const client = new pg.Client({
  connectionString: url,
  options: "-c default_transaction_read_only=on",
  application_name: "veterinaria-test-db-identity",
  connectionTimeoutMillis: TIMEOUT_MS,
  query_timeout: TIMEOUT_MS,
  statement_timeout: TIMEOUT_MS,
});
// Late socket errors surface through the rejected promises below; don't crash on the event.
client.on("error", () => undefined);

// The JavaScript client owns a Connection with a socket; the native one doesn't.
if (typeof client.connection?.stream?.destroy !== "function") {
  throw new Error(`Database identity check: unexpected pg client implementation (no socket transport). ${ABORT}`);
}

let identity: { database: unknown; read_only: unknown } | undefined;
let checkProblem: string | null = null;
try {
  await client.connect();
  const result = await client.query<{ database: string; read_only: string }>(
    "SELECT current_database() AS database, current_setting('transaction_read_only') AS read_only",
  );
  identity = result.rows[0];
} catch (error) {
  checkProblem = describeError(error);
}
const closeProblem = await close(client);

if (checkProblem !== null || closeProblem !== null) {
  const problems = [checkProblem, closeProblem].filter((problem) => problem !== null).join("; ");
  throw new Error(`Database identity check against ${target} failed (${problems}). ${ABORT}`);
}
if (identity?.database !== EXPECTED_DATABASE) {
  throw new Error(
    `Database identity check: the server reports database "${String(identity?.database)}", expected "${EXPECTED_DATABASE}". ${ABORT}`,
  );
}
if (identity.read_only !== "on") {
  throw new Error(`Database identity check: the verification session isn't read-only. ${ABORT}`);
}
