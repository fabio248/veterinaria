/**
 * Read-only check of the clinical test database, to run before any Prisma CLI
 * command against it (migrate status / deploy). Contains no credentials: the
 * connection comes from `.env.test`.
 *
 * Usage (PowerShell, from the repo root):
 *   Remove-Item Env:DATABASE_URL, Env:PGHOST, Env:PGHOSTADDR, Env:PGPORT, Env:PGDATABASE, Env:PGSERVICE -ErrorAction SilentlyContinue
 *   $env:DOTENV_CONFIG_PATH = ".env.test"; $env:DOTENV_CONFIG_OVERRIDE = "true"
 *   npx tsx scripts/verify-clinical-test-db.mts
 *
 * Steps (aborts at the first failure):
 *   1. Resolves `prisma.config.ts` with the current environment, exactly as the
 *      Prisma CLI would, and checks its datasource URL targets
 *      127.0.0.1:5433/veterinaria_test. Prisma 7 doesn't load .env files
 *      itself; the URL comes from the `dotenv/config` import in that file
 *      (DOTENV_CONFIG_PATH / DOTENV_CONFIG_OVERRIDE apply) or from an
 *      already-set DATABASE_URL.
 *   2. Loads `.env.test` through the same guard as the clinical tests and
 *      checks it resolves to the same target.
 *   3. Connects with default_transaction_read_only=on and runs SELECTs only:
 *      current_database(), applied Prisma migrations, whether `consultations`
 *      exists.
 * Output shows host, port and database names only, never credentials.
 */
import pg from "pg";
import { assertClinicalTestDatabase, describeDatabaseTarget, loadClinicalTestEnv } from "../src/test/clinical-db-env";

const EXPECTED_DATABASE = "veterinaria_test";

// 1. What the Prisma CLI would use right now.
const { default: prismaConfig } = await import("../prisma.config");
const cliUrl: string | undefined = prismaConfig.datasource?.url;
console.log("1. Prisma CLI target (prisma.config.ts):", describeDatabaseTarget(cliUrl));
assertClinicalTestDatabase(cliUrl);

// 2. What the clinical tests will use.
loadClinicalTestEnv(".env.test");
const testUrl = process.env.DATABASE_URL;
console.log("2. Clinical tests target (.env.test):   ", describeDatabaseTarget(testUrl));
if (describeDatabaseTarget(testUrl) !== describeDatabaseTarget(cliUrl)) {
  throw new Error("Prisma CLI and clinical tests resolve to different databases. Aborting.");
}

// 3. Ask the server, read-only.
const client = new pg.Client({ connectionString: testUrl, options: "-c default_transaction_read_only=on" });
await client.connect();
try {
  const {
    rows: [info],
  } = await client.query(`
    SELECT current_database()                                AS database,
           current_setting('server_version')                 AS server_version,
           current_setting('transaction_read_only')          AS read_only,
           to_regclass('public._prisma_migrations') IS NOT NULL AS has_migrations_table,
           to_regclass('public.consultations') IS NOT NULL      AS has_consultations_table`);
  console.log("3. Server:", info);
  if (info.database !== EXPECTED_DATABASE) {
    throw new Error(`Connected to "${info.database}", expected "${EXPECTED_DATABASE}". Aborting.`);
  }
  if (info.read_only !== "on") throw new Error("Session isn't read-only. Aborting.");

  if (info.has_migrations_table) {
    const { rows } = await client.query(`
      SELECT migration_name,
             finished_at IS NOT NULL    AS finished,
             rolled_back_at IS NOT NULL AS rolled_back
      FROM _prisma_migrations
      ORDER BY started_at`);
    console.log("   Applied Prisma migrations:");
    console.table(rows);
  } else {
    console.log("   No _prisma_migrations table: the database has never been migrated.");
  }
  console.log("OK: every check targets 127.0.0.1:5433/veterinaria_test.");
} finally {
  await client.end();
}
