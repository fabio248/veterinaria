/**
 * Contract of the PostgreSQL test targets: profiles, allowed / forbidden
 * destinations, the run manifest and the identity checks, as PURE functions.
 *
 * Nothing here opens a connection, spawns a process or imports `pg` / Prisma,
 * so it can be loaded by Vitest configs, setup files, the per-file guard, the
 * prepare script and unit tests alike. I/O lives in src/test/test-db-identity.ts.
 *
 * Profiles (deny by default):
 * - `legacy`: the historical target, exactly 127.0.0.1:5433/veterinaria_test
 *   (src/test/clinical-db-env.ts). Used by `npm run test:db` and
 *   `npm run test:clinical-db`; nothing can widen it.
 * - `isolated`: an explicitly selected, disposable PostgreSQL created by
 *   scripts/prepare-isolated-test-db.mts. Loopback only, a reserved port range,
 *   a `veterinaria_itest_<token>` database, and an identity that must match a
 *   run manifest AND facts gathered independently of DATABASE_URL (Docker
 *   metadata, the server's system_identifier, an in-database marker).
 *
 * There is deliberately no way to skip or relax a check: no "skip" variable,
 * no "unsafe" profile. Any unknown value is an error.
 *
 * Error messages show host, port, database, profile and the failed check,
 * never credentials or a full connection string.
 */
import { CLINICAL_TEST_TARGET, describeDatabaseTarget } from "./clinical-db-env";

export const TEST_DB_PROFILES = ["legacy", "isolated"] as const;
export type TestDbProfile = (typeof TEST_DB_PROFILES)[number];

/** Databases no test may ever target in the isolated profile (legacy keeps its exact target). */
export const PROTECTED_DATABASES = ["mydb", "veterinaria_test", "veterinaria_e2e", "veterinaria_e2e_security"] as const;

/** Ports of the team's long-lived PostgreSQL instances; never an isolated target. */
export const PROTECTED_PORTS = [5433, 5434, 5435] as const;

/** Ports in use by disposable instances of earlier validation stages; not reusable without authorization. */
export const RESERVED_PORTS = [5436] as const;

/** Isolated targets: loopback, reserved range, dedicated name. */
export const ISOLATED_HOST = "127.0.0.1";
export const ISOLATED_PORT_RANGE = { min: 5440, max: 5499 } as const;
export const ISOLATED_TOKEN_PATTERN = /^[a-z0-9]{8,32}$/;
export const ISOLATED_DATABASE_PREFIX = "veterinaria_itest_";
export const ISOLATED_CONTAINER_PREFIX = "veterinaria-itest-";
export const ISOLATED_SCHEMA = "public";

/** Files written by the prepare script, relative to the repository root (git-ignored directory). */
export const TEST_DB_DIR = ".test-db";
export const ISOLATED_ENV_FILE = `${TEST_DB_DIR}/isolated.env`;
export const MANIFEST_FILE = `${TEST_DB_DIR}/manifest.json`;

export const MANIFEST_VERSION = 1;
export const PREPARE_TOOL = "scripts/prepare-isolated-test-db.mts";

/** Docker labels set by the prepare script on the container. */
export const LABEL_RUN_ID = "veterinaria.itest.run_id";
export const LABEL_DATABASE = "veterinaria.itest.database";
export const LABEL_PURPOSE = "veterinaria.itest.purpose";
export const LABEL_PURPOSE_VALUE = "disposable-integration-tests";

/** In-database marker created by the prepare script (never by the tests). */
export const MARKER_TABLE = "_itest_identity";

/**
 * Session-level advisory lock held by Vitest's global setup for the whole run
 * (pg_try_advisory_lock(int4, int4)); the holder's application_name carries the run id.
 */
export const ADVISORY_LOCK_KEY = { classid: 8420, objid: 6203 } as const;
export const LOCK_APPLICATION_PREFIX = "veterinaria-itest-lock:";

export class TestDbGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestDbGuardError";
  }
}

function fail(message: string): never {
  throw new TestDbGuardError(message);
}

// ---------------------------------------------------------------------------
// Profile selection
// ---------------------------------------------------------------------------

/** Parses a profile name; missing or unknown values are errors. */
export function parseTestDbProfile(value: string | undefined, source: string): TestDbProfile {
  if (value === undefined || value === "") fail(`TEST_DB_PROFILE is missing in ${source}; select a profile explicitly.`);
  if (!(TEST_DB_PROFILES as readonly string[]).includes(value)) {
    fail(`Unknown TEST_DB_PROFILE "${value}" in ${source}; allowed: ${TEST_DB_PROFILES.join(", ")}.`);
  }
  return value as TestDbProfile;
}

/**
 * The isolated profile must be chosen explicitly in its env file, and an
 * inherited TEST_DB_PROFILE (shell, CI) may only agree with it.
 */
export function assertIsolatedProfileSelection(fileValue: string | undefined, inheritedValue: string | undefined): void {
  const fromFile = parseTestDbProfile(fileValue, ISOLATED_ENV_FILE);
  if (fromFile !== "isolated") fail(`${ISOLATED_ENV_FILE} selects "${fromFile}"; the isolated suites require "isolated".`);
  if (inheritedValue !== undefined && inheritedValue !== "isolated") {
    fail(`Contradictory TEST_DB_PROFILE: the environment says "${inheritedValue}", ${ISOLATED_ENV_FILE} says "isolated".`);
  }
}

/**
 * The legacy suites never change target: `.env.test` may only omit
 * TEST_DB_PROFILE or set it to "legacy", and so may the environment.
 */
export function assertLegacyProfileSelection(fileValue: string | undefined, inheritedValue: string | undefined): void {
  if (fileValue !== undefined && fileValue !== "legacy") {
    fail(`.env.test sets TEST_DB_PROFILE="${fileValue}"; the legacy suites only accept "legacy" (use the isolated scripts instead).`);
  }
  if (inheritedValue !== undefined && inheritedValue !== "legacy") {
    fail(`Contradictory TEST_DB_PROFILE: the environment says "${inheritedValue}" but a legacy suite is running.`);
  }
}

// ---------------------------------------------------------------------------
// Destination
// ---------------------------------------------------------------------------

export type ParsedTarget = {
  protocol: string;
  host: string;
  port: number | null;
  database: string;
  hasUser: boolean;
  hasPassword: boolean;
  params: Record<string, string>;
};

/** Parses a Postgres URL without keeping the password. Null if it isn't a valid URL. */
export function parseTarget(url: string | undefined): ParsedTarget | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const params: Record<string, string> = {};
  for (const [key, value] of parsed.searchParams) params[key] = value;
  return {
    protocol: parsed.protocol,
    host: parsed.hostname,
    port: parsed.port === "" ? null : Number(parsed.port),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    hasUser: parsed.username !== "",
    hasPassword: parsed.password !== "",
    params,
  };
}

/** `veterinaria_itest_<token>` → `<token>`, or null. */
export function isolatedToken(database: string): string | null {
  if (!database.startsWith(ISOLATED_DATABASE_PREFIX)) return null;
  const token = database.slice(ISOLATED_DATABASE_PREFIX.length);
  return ISOLATED_TOKEN_PATTERN.test(token) ? token : null;
}

export function isProtectedDatabase(database: string): boolean {
  return (PROTECTED_DATABASES as readonly string[]).includes(database.toLowerCase());
}

export function isForbiddenPort(port: number): boolean {
  return (PROTECTED_PORTS as readonly number[]).includes(port) || (RESERVED_PORTS as readonly number[]).includes(port);
}

/** Throws unless `url` is an acceptable isolated target. Never echoes credentials. */
export function assertIsolatedTarget(url: string | undefined): ParsedTarget {
  const target = parseTarget(url);
  if (!target) fail("Isolated DATABASE_URL is missing or isn't a valid URL.");
  const where = describeDatabaseTarget(url);
  const problems: string[] = [];
  if (target.protocol !== "postgresql:" && target.protocol !== "postgres:") problems.push(`protocol "${target.protocol}"`);
  if (target.host !== ISOLATED_HOST) problems.push(`host "${target.host}" (only ${ISOLATED_HOST})`);
  if (target.port === null || !Number.isInteger(target.port)) {
    problems.push("no explicit port");
  } else {
    if (isForbiddenPort(target.port)) problems.push(`protected/reserved port ${target.port}`);
    if (target.port < ISOLATED_PORT_RANGE.min || target.port > ISOLATED_PORT_RANGE.max) {
      problems.push(`port ${target.port} outside ${ISOLATED_PORT_RANGE.min}-${ISOLATED_PORT_RANGE.max}`);
    }
  }
  if (isProtectedDatabase(target.database)) problems.push(`protected database "${target.database}"`);
  else if (isolatedToken(target.database) === null) problems.push(`database "${target.database}" isn't ${ISOLATED_DATABASE_PREFIX}<token>`);
  const extraParams = Object.keys(target.params).filter((key) => key !== "schema");
  if (extraParams.length > 0) problems.push(`query parameters ${extraParams.map((key) => `"${key}"`).join(", ")}`);
  if (target.params.schema !== undefined && target.params.schema !== ISOLATED_SCHEMA) problems.push(`schema "${target.params.schema}"`);
  if (!target.hasUser || !target.hasPassword) problems.push("no explicit user and password");
  if (problems.length > 0) fail(`Isolated target ${where} rejected (${problems.join("; ")}).`);
  return target;
}

/** True only for exactly the legacy target (same host/port/database rule as clinical-db-env). */
export function isLegacyTarget(url: string | undefined): boolean {
  const target = parseTarget(url);
  return (
    target !== null &&
    (target.protocol === "postgresql:" || target.protocol === "postgres:") &&
    target.host === CLINICAL_TEST_TARGET.host &&
    String(target.port) === CLINICAL_TEST_TARGET.port &&
    target.database === CLINICAL_TEST_TARGET.database
  );
}

// ---------------------------------------------------------------------------
// Migration target (prepare script). prisma.config.ts resolves
// DATABASE_URL_UNPOOLED ?? DATABASE_URL and imports dotenv/config.
// ---------------------------------------------------------------------------

/** The variables prisma.config.ts reads to pick the Prisma CLI's datasource. */
export const MIGRATION_TARGET_VARIABLES = ["DATABASE_URL", "DATABASE_URL_UNPOOLED"] as const;

function isMigrationTargetVariable(key: string): boolean {
  return (MIGRATION_TARGET_VARIABLES as readonly string[]).includes(key.toUpperCase());
}

/**
 * Shell variables the prepare script refuses to inherit, because they could
 * redirect a connection or the Prisma CLI. Matched case-insensitively: Windows
 * environment names are case-insensitive, so `database_url_unpooled` counts too.
 */
export function inheritedRedirectVariables(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((key) => {
    const upper = key.toUpperCase();
    return isMigrationTargetVariable(key) || upper === "TEST_DB_PROFILE" || upper === "NODE_PG_FORCE_NATIVE" || upper.startsWith("DOTENV_CONFIG_");
  });
}

/**
 * The Prisma CLI's environment with BOTH datasource variables naming the
 * authorized isolated URL. Any other spelling of them is dropped first, so the
 * child never gets two names for one (case-insensitive) Windows variable. With
 * both set, dotenv (which never overrides a set variable) can't introduce
 * another target from a .env file.
 */
export function withMigrationTarget(env: Record<string, string>, databaseUrl: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) if (!isMigrationTargetVariable(key)) result[key] = value;
  result.DATABASE_URL = databaseUrl;
  result.DATABASE_URL_UNPOOLED = databaseUrl;
  return result;
}

export type ConfigTargetObservation = {
  /** DATABASE_URL and DATABASE_URL_UNPOOLED before prisma.config.ts was loaded. */
  given: string | undefined;
  givenUnpooled: string | undefined;
  /** prisma.config.ts's datasource.url. */
  resolved: string | undefined;
  /** Both variables after loading it (its dotenv import may have changed them). */
  afterDatabaseUrl: string | undefined;
  afterUnpooled: string | undefined;
};

/**
 * The pre-migration check: both variables named the same non-empty URL,
 * prisma.config.ts resolves to exactly it, and loading the config changed
 * neither of them. Anything else is a refusal (fail closed).
 */
export function configTargetUnchanged(observation: ConfigTargetObservation): boolean {
  const { given, givenUnpooled, resolved, afterDatabaseUrl, afterUnpooled } = observation;
  return (
    typeof given === "string" &&
    given !== "" &&
    givenUnpooled === given &&
    resolved === given &&
    afterDatabaseUrl === given &&
    afterUnpooled === given
  );
}

// ---------------------------------------------------------------------------
// Run manifest (written by the prepare script; no secrets)
// ---------------------------------------------------------------------------

export type RunManifest = {
  version: typeof MANIFEST_VERSION;
  profile: "isolated";
  runId: string;
  createdAt: string;
  container: { id: string; name: string; imageId: string };
  postgres: { systemIdentifier: string; serverVersion: string };
  target: { host: string; port: number; database: string };
  provenance: { tool: typeof PREPARE_TOOL; identitySource: "docker-exec-local-socket"; migrations: number };
};

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CONTAINER_ID = /^[0-9a-f]{64}$/;
const IMAGE_ID = /^sha256:[0-9a-f]{64}$/;
const SYSTEM_IDENTIFIER = /^[0-9]{1,20}$/;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[], where: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    fail(`Run manifest: ${where} must have exactly the keys ${expected.join(", ")}.`);
  }
}

/** Rejects anything that looks like a credential or a connection string anywhere in the manifest. */
function assertNoSecrets(value: unknown, path = "manifest"): void {
  if (typeof value === "string") {
    if (value.includes("://") || /password|passwd|secret|token/i.test(value)) fail(`Run manifest: ${path} looks like a secret or URL.`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSecrets(item, `${path}[${index}]`));
    return;
  }
  if (isRecord(value)) for (const [key, item] of Object.entries(value)) assertNoSecrets(item, `${path}.${key}`);
}

/** Validates the parsed manifest JSON strictly. */
export function parseRunManifest(raw: unknown): RunManifest {
  if (!isRecord(raw)) fail("Run manifest isn't a JSON object.");
  assertNoSecrets(raw);
  exactKeys(raw, ["version", "profile", "runId", "createdAt", "container", "postgres", "target", "provenance"], "the root");
  if (raw.version !== MANIFEST_VERSION) fail(`Run manifest: unsupported version ${String(raw.version)}.`);
  if (raw.profile !== "isolated") fail(`Run manifest: profile "${String(raw.profile)}" isn't "isolated".`);
  if (typeof raw.runId !== "string" || !UUID_V4.test(raw.runId)) fail("Run manifest: runId isn't a UUID v4.");
  if (typeof raw.createdAt !== "string" || !ISO_INSTANT.test(raw.createdAt)) fail("Run manifest: createdAt isn't an ISO-8601 UTC instant.");

  const { container, postgres, target, provenance } = raw;
  if (!isRecord(container)) fail("Run manifest: container must be an object.");
  exactKeys(container, ["id", "name", "imageId"], "container");
  if (typeof container.id !== "string" || !CONTAINER_ID.test(container.id)) fail("Run manifest: container.id isn't a full Docker id.");
  if (typeof container.name !== "string" || !container.name.startsWith(ISOLATED_CONTAINER_PREFIX)) fail("Run manifest: container.name isn't an itest container.");
  if (typeof container.imageId !== "string" || !IMAGE_ID.test(container.imageId)) fail("Run manifest: container.imageId isn't a sha256 image id.");

  if (!isRecord(postgres)) fail("Run manifest: postgres must be an object.");
  exactKeys(postgres, ["systemIdentifier", "serverVersion"], "postgres");
  if (typeof postgres.systemIdentifier !== "string" || !SYSTEM_IDENTIFIER.test(postgres.systemIdentifier)) fail("Run manifest: postgres.systemIdentifier isn't numeric.");
  if (typeof postgres.serverVersion !== "string" || !/^\d+(\.\d+)*$/.test(postgres.serverVersion)) fail("Run manifest: postgres.serverVersion is invalid.");

  if (!isRecord(target)) fail("Run manifest: target must be an object.");
  exactKeys(target, ["host", "port", "database"], "target");
  if (target.host !== ISOLATED_HOST) fail(`Run manifest: target.host must be ${ISOLATED_HOST}.`);
  if (typeof target.port !== "number" || !Number.isInteger(target.port) || isForbiddenPort(target.port) || target.port < ISOLATED_PORT_RANGE.min || target.port > ISOLATED_PORT_RANGE.max) {
    fail("Run manifest: target.port isn't an allowed isolated port.");
  }
  if (typeof target.database !== "string" || isProtectedDatabase(target.database) || isolatedToken(target.database) === null) {
    fail("Run manifest: target.database isn't an itest database.");
  }
  const token = isolatedToken(target.database);
  if (container.name !== `${ISOLATED_CONTAINER_PREFIX}${token}`) fail("Run manifest: container.name and target.database don't share the run token.");

  if (!isRecord(provenance)) fail("Run manifest: provenance must be an object.");
  exactKeys(provenance, ["tool", "identitySource", "migrations"], "provenance");
  if (provenance.tool !== PREPARE_TOOL) fail("Run manifest: provenance.tool isn't the prepare script.");
  if (provenance.identitySource !== "docker-exec-local-socket") fail("Run manifest: provenance.identitySource is unsupported.");
  if (typeof provenance.migrations !== "number" || !Number.isInteger(provenance.migrations) || provenance.migrations < 1) fail("Run manifest: provenance.migrations is invalid.");

  return raw as unknown as RunManifest;
}

/** The URL given to the tests must name exactly the manifest's target. */
export function assertManifestMatchesTarget(manifest: RunManifest, url: string | undefined): void {
  const target = assertIsolatedTarget(url);
  const problems: string[] = [];
  if (target.host !== manifest.target.host) problems.push("host");
  if (target.port !== manifest.target.port) problems.push("port");
  if (target.database !== manifest.target.database) problems.push("database");
  if (problems.length > 0) {
    fail(`DATABASE_URL (${describeDatabaseTarget(url)}) doesn't match the run manifest (${manifest.target.host}:${manifest.target.port}/${manifest.target.database}): ${problems.join(", ")}.`);
  }
}

// ---------------------------------------------------------------------------
// Container provenance (Docker metadata, independent of DATABASE_URL)
// ---------------------------------------------------------------------------

export type ContainerFacts = {
  id: string;
  name: string;
  imageId: string;
  running: boolean;
  labels: Record<string, string>;
  /** Host bindings of the container's 5432/tcp. */
  portBindings: { hostIp: string; hostPort: string }[];
  mounts: number;
  tmpfsPaths: string[];
  restartPolicy: string;
};

export function assertContainerProvenance(manifest: RunManifest, facts: ContainerFacts): void {
  const problems: string[] = [];
  if (facts.id !== manifest.container.id) problems.push("container id");
  if (facts.name.replace(/^\//, "") !== manifest.container.name) problems.push("container name");
  if (facts.imageId !== manifest.container.imageId) problems.push("image id");
  if (!facts.running) problems.push("container not running");
  if (facts.labels[LABEL_RUN_ID] !== manifest.runId) problems.push(`label ${LABEL_RUN_ID}`);
  if (facts.labels[LABEL_DATABASE] !== manifest.target.database) problems.push(`label ${LABEL_DATABASE}`);
  if (facts.labels[LABEL_PURPOSE] !== LABEL_PURPOSE_VALUE) problems.push(`label ${LABEL_PURPOSE}`);
  const expectedBinding = facts.portBindings.length === 1 && facts.portBindings[0].hostIp === ISOLATED_HOST && facts.portBindings[0].hostPort === String(manifest.target.port);
  if (!expectedBinding) problems.push(`port binding (expected only ${ISOLATED_HOST}:${manifest.target.port})`);
  if (facts.mounts !== 0) problems.push("persistent mounts");
  if (!facts.tmpfsPaths.includes("/var/lib/postgresql/data")) problems.push("data directory isn't tmpfs");
  if (facts.restartPolicy !== "no" && facts.restartPolicy !== "") problems.push(`restart policy "${facts.restartPolicy}"`);
  if (problems.length > 0) fail(`Container provenance check failed for ${manifest.container.name}: ${problems.join("; ")}.`);
}

// ---------------------------------------------------------------------------
// Observed identity (what the server reports over DATABASE_URL)
// ---------------------------------------------------------------------------

export type MarkerRow = { runId: string; disposable: boolean; containerId: string; database: string };

export type ObservedIdentity = {
  database: string;
  systemIdentifier: string | null;
  readOnly: boolean;
  /** null when the marker table doesn't exist; [] when it has no rows. */
  marker: MarkerRow[] | null;
};

export function assertObservedIdentity(manifest: RunManifest, observed: ObservedIdentity): void {
  const problems: string[] = [];
  if (!observed.readOnly) problems.push("verification session isn't read-only");
  if (isProtectedDatabase(observed.database)) problems.push(`server reports protected database "${observed.database}"`);
  if (observed.database !== manifest.target.database) problems.push(`server reports database "${observed.database}"`);
  if (observed.systemIdentifier === null) problems.push("system_identifier unavailable (insufficient privileges?)");
  else if (observed.systemIdentifier !== manifest.postgres.systemIdentifier) problems.push("system_identifier differs from the manifest");
  if (observed.marker === null) problems.push(`marker table ${MARKER_TABLE} missing (not a prepared disposable database)`);
  else if (observed.marker.length !== 1) problems.push(`marker table has ${observed.marker.length} rows (expected 1)`);
  else {
    const [row] = observed.marker;
    if (row.runId !== manifest.runId) problems.push("marker run_id differs from the manifest");
    if (row.disposable !== true) problems.push("marker isn't flagged disposable");
    if (row.containerId !== manifest.container.id) problems.push("marker container_id differs from the manifest");
    if (row.database !== manifest.target.database) problems.push("marker database differs from the manifest");
  }
  if (problems.length > 0) fail(`Identity check against ${manifest.target.host}:${manifest.target.port}/${manifest.target.database} failed: ${problems.join("; ")}.`);
}

// ---------------------------------------------------------------------------
// Run lock (held by Vitest's global setup on a dedicated session)
// ---------------------------------------------------------------------------

export function lockApplicationName(runId: string): string {
  return `${LOCK_APPLICATION_PREFIX}${runId}`;
}

/** Workers require exactly one granted holder of the run lock, and it must be this run's session. */
export function assertRunLockHeld(manifest: RunManifest, holders: string[]): void {
  const expected = lockApplicationName(manifest.runId);
  if (holders.length === 0) fail("Run lock isn't held: the global setup didn't run or its session was lost. Refusing to run tests.");
  if (holders.length !== 1 || holders[0] !== expected) fail("Run lock is held by another session or run. Refusing to run tests.");
}
