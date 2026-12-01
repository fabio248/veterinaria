/**
 * Database guard for the clinical integration tests (vitest.clinical.config.mts).
 *
 * Those tests write (inside transactions that roll back) and must only ever
 * touch the local, isolated test database:
 *
 *   postgresql://…@127.0.0.1:5433/veterinaria_test[?schema=…]
 *
 * The connection always comes from `.env.test`, overriding anything already in
 * the environment (e.g. a shell that exported the development DATABASE_URL),
 * and is checked three times: when the Vitest config loads, in the setup file
 * of each worker, and in each test file before Prisma is imported. Error
 * messages show host, port and database only, never credentials.
 */
import { readFileSync } from "node:fs";
import { parse } from "dotenv";

/** The only database the clinical integration tests may connect to. */
export const CLINICAL_TEST_TARGET = { host: "127.0.0.1", port: "5433", database: "veterinaria_test" } as const;

/** Kept for readability at call sites and in error messages. */
export const CLINICAL_TEST_DATABASE = CLINICAL_TEST_TARGET.database;

const ALLOWED_PROTOCOLS = new Set(["postgresql:", "postgres:"]);

/**
 * The only query parameter allowed. Others are rejected because node-postgres
 * honors some of them as connection overrides (e.g. `host=` points the client
 * at a different server than the one in the URL authority).
 */
const ALLOWED_PARAMS = new Set(["schema"]);

/** Environment variables libpq / node-postgres may use to pick a server. */
export const PG_CONNECTION_ENV = ["PGHOST", "PGHOSTADDR", "PGPORT", "PGDATABASE", "PGSERVICE", "PGSERVICEFILE"] as const;

type Env = Record<string, string | undefined>;

/** A UTF-8 byte-order mark at the start of the file. */
const BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

type ParsedTarget = { protocol: string; host: string; port: string; database: string; params: string[] };

function parseTarget(url: string | undefined): ParsedTarget | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return {
      protocol: parsed.protocol,
      host: parsed.hostname,
      port: parsed.port,
      database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
      params: [...parsed.searchParams.keys()],
    };
  } catch {
    return null;
  }
}

/** The database name in a Postgres URL, or null if it can't be parsed. */
export function databaseName(url: string | undefined): string | null {
  return parseTarget(url)?.database || null;
}

/** `host:port/database` for a Postgres URL, without credentials. */
export function describeDatabaseTarget(url: string | undefined): string {
  const target = parseTarget(url);
  if (!target) return "no valid database URL";
  return `${target.host || "?"}:${target.port || "(default port)"}/${target.database || "?"}`;
}

/** Throws unless `url` points exactly at 127.0.0.1:5433/veterinaria_test. */
export function assertClinicalTestDatabase(url: string | undefined): void {
  const target = parseTarget(url);
  const { host, port, database } = CLINICAL_TEST_TARGET;
  const problems: string[] = [];

  if (!target) {
    problems.push("it isn't a valid URL");
  } else {
    if (!ALLOWED_PROTOCOLS.has(target.protocol)) problems.push(`protocol "${target.protocol}"`);
    if (target.host !== host) problems.push(`host "${target.host}"`);
    if (target.port !== port) problems.push(`port "${target.port || "(default)"}"`);
    if (target.database !== database) problems.push(`database "${target.database}"`);
    const extra = target.params.filter((param) => !ALLOWED_PARAMS.has(param));
    if (extra.length > 0) problems.push(`query parameters ${extra.map((param) => `"${param}"`).join(", ")}`);
  }

  if (problems.length > 0) {
    throw new Error(
      `Clinical integration tests only run against ${host}:${port}/${database}, ` +
        `but DATABASE_URL points to ${describeDatabaseTarget(url)} (${problems.join("; ")}). ` +
        "Aborting before Prisma is initialized.",
    );
  }
}

/**
 * Reads and validates `envFile` without touching the environment. DATABASE_URL
 * must be defined in the file itself, and the file can't set PG* variables.
 */
export function readClinicalTestEnv(envFile: string): Record<string, string> {
  let contents: string;
  try {
    contents = readFileSync(envFile, "utf8");
  } catch {
    throw new Error(`Clinical integration tests need ${envFile} with DATABASE_URL for ${CLINICAL_TEST_DATABASE}.`);
  }

  const parsed = parse(contents.replace(BOM, ""));
  if (!parsed.DATABASE_URL) {
    throw new Error(`${envFile} doesn't define DATABASE_URL; refusing to fall back to the inherited environment.`);
  }
  const pgOverrides = PG_CONNECTION_ENV.filter((name) => name in parsed);
  if (pgOverrides.length > 0) {
    throw new Error(`${envFile} must not set ${pgOverrides.join(", ")}; the connection comes from DATABASE_URL only.`);
  }
  assertClinicalTestDatabase(parsed.DATABASE_URL);
  return parsed;
}

/**
 * Loads `envFile` into `env`, overriding existing values and removing PG*
 * connection variables, then re-checks the result.
 */
export function loadClinicalTestEnv(envFile: string, env: Env = process.env): void {
  const vars = readClinicalTestEnv(envFile);
  for (const name of PG_CONNECTION_ENV) delete env[name];
  Object.assign(env, vars);
  assertClinicalTestDatabase(env.DATABASE_URL);
}
