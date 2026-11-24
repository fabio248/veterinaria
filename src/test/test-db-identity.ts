/**
 * I/O side of the isolated-profile guard: reads the env file and the run
 * manifest, inspects the container through Docker, asks the server who it is
 * over a read-only session, and holds the run lock.
 *
 * Order (each step only runs if the previous one passed):
 *   1. explicit profile selection (.test-db/isolated.env, no contradiction with the environment)
 *   2. pure validation of the configuration
 *   3. allowed destination (loopback, reserved port range, itest database, no protected names/ports)
 *   4. manifest loaded and validated, and it names exactly that destination
 *   5. container provenance (docker inspect of the manifest's container id: labels, port binding, tmpfs, image)
 *   6. first connection (read-only session, JavaScript pg client, explicit credentials)
 *   7. real identity (current_database, system_identifier)
 *   8. in-database marker (_itest_identity: run_id, disposable, container_id, database)
 *   9. run lock: acquired by the global setup / verified as held by the workers
 *  10. only then are test files imported (fixtures, Prisma)
 *
 * Why the expected identity can't be forged by DATABASE_URL alone: the URL only
 * says where to connect. The expected system_identifier was read by the prepare
 * script through `docker exec` on the container's local socket (not through the
 * URL), the run id is stored in Docker labels and in a marker table the tests
 * never create, and the container's published port must be the URL's port.
 * Protected databases have no marker, a different system_identifier and no
 * matching container, so pointing the URL at them always fails.
 *
 * Dependencies are injectable so the whole sequence can be unit-tested with
 * doubles (src/test/test-db-identity.test.ts) without Docker or PostgreSQL.
 */
import type { Client } from "pg";
import {
  ADVISORY_LOCK_KEY,
  assertContainerProvenance,
  assertIsolatedProfileSelection,
  assertIsolatedTarget,
  assertManifestMatchesTarget,
  assertObservedIdentity,
  assertRunLockHeld,
  type ContainerFacts,
  ISOLATED_ENV_FILE,
  lockApplicationName,
  MANIFEST_FILE,
  MARKER_TABLE,
  type MarkerRow,
  type ObservedIdentity,
  parseRunManifest,
  type RunManifest,
  TestDbGuardError,
} from "./test-db-profile";

const CONNECT_TIMEOUT_MS = 10_000;
const CLOSE_TIMEOUT_MS = 2_000;

/** Variables libpq / node-postgres could use to redirect or complete a connection. */
export function dropPgVariables(env: Record<string, string | undefined> = process.env): void {
  for (const key of Object.keys(env)) if (/^PG/i.test(key)) delete env[key];
}

// ---------------------------------------------------------------------------
// Injectable dependencies
// ---------------------------------------------------------------------------

/** The subset of pg.Client used here (so tests can pass a double). */
export type QueryClient = {
  connect(): Promise<unknown>;
  query<Row extends object = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  end(): Promise<unknown>;
  on(event: "error", listener: (error: Error) => void): unknown;
};

export type GuardDeps = {
  /** Reads a UTF-8 file relative to the repository root. */
  readFile: (relativePath: string) => string;
  /** Parses dotenv contents (dotenv.parse). */
  parseEnv: (contents: string) => Record<string, string>;
  /** Docker metadata of a container id (docker inspect), or throws. */
  inspectContainer: (containerId: string) => ContainerFacts;
  /** A new, not yet connected client. */
  createClient: (options: { connectionString: string; applicationName: string; readOnly: boolean }) => QueryClient;
  /** The process environment as seen by the caller (for contradiction checks). */
  env: Record<string, string | undefined>;
};

export type IsolatedAuthorization = {
  profile: "isolated";
  runId: string;
  database: string;
  systemIdentifier: string;
  databaseUrl: string;
};

// ---------------------------------------------------------------------------
// Steps 1-4: configuration, destination, manifest (no network)
// ---------------------------------------------------------------------------

export type IsolatedConfig = { databaseUrl: string; manifest: RunManifest };

/** Reads and checks .test-db/isolated.env and .test-db/manifest.json. No connection, no Docker. */
export function loadIsolatedConfig(deps: Pick<GuardDeps, "readFile" | "parseEnv" | "env">): IsolatedConfig {
  let contents: string;
  try {
    contents = deps.readFile(ISOLATED_ENV_FILE);
  } catch {
    throw new TestDbGuardError(`${ISOLATED_ENV_FILE} is missing: run the prepare script first (npm run test-db:prepare-isolated).`);
  }
  const vars = deps.parseEnv(contents.replace(/^﻿/, ""));
  // 1. explicit selection, no contradiction
  assertIsolatedProfileSelection(vars.TEST_DB_PROFILE, deps.env.TEST_DB_PROFILE);
  // 2. pure configuration checks
  const unexpected = Object.keys(vars).filter((key) => key !== "DATABASE_URL" && key !== "TEST_DB_PROFILE");
  if (unexpected.length > 0) throw new TestDbGuardError(`${ISOLATED_ENV_FILE} may only define DATABASE_URL and TEST_DB_PROFILE (found ${unexpected.join(", ")}).`);
  if (!vars.DATABASE_URL) throw new TestDbGuardError(`${ISOLATED_ENV_FILE} doesn't define DATABASE_URL.`);
  const inheritedUrl = deps.env.DATABASE_URL;
  if (inheritedUrl !== undefined && inheritedUrl !== vars.DATABASE_URL) {
    throw new TestDbGuardError(`Contradictory DATABASE_URL: the environment and ${ISOLATED_ENV_FILE} name different targets.`);
  }
  // 3. allowed destination
  assertIsolatedTarget(vars.DATABASE_URL);
  // 4. manifest
  let raw: unknown;
  try {
    raw = JSON.parse(deps.readFile(MANIFEST_FILE));
  } catch {
    throw new TestDbGuardError(`${MANIFEST_FILE} is missing or isn't valid JSON: run the prepare script first.`);
  }
  const manifest = parseRunManifest(raw);
  assertManifestMatchesTarget(manifest, vars.DATABASE_URL);
  return { databaseUrl: vars.DATABASE_URL, manifest };
}

// ---------------------------------------------------------------------------
// Steps 6-8: first connection, identity, marker
// ---------------------------------------------------------------------------

/** Closes a client; never throws, never hangs longer than CLOSE_TIMEOUT_MS. */
export async function closeQuietly(client: QueryClient): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    client.end().catch(() => undefined),
    new Promise((resolve) => {
      timer = setTimeout(resolve, CLOSE_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}

/** Queries what the connected server reports about itself. */
export async function observeIdentity(client: QueryClient): Promise<ObservedIdentity> {
  const {
    rows: [base],
  } = await client.query<{ database: string; read_only: string; marker_exists: boolean }>(
    `SELECT current_database() AS database,
            current_setting('transaction_read_only') AS read_only,
            to_regclass('public.${MARKER_TABLE}') IS NOT NULL AS marker_exists`,
  );
  let systemIdentifier: string | null = null;
  try {
    const {
      rows: [control],
    } = await client.query<{ system_identifier: string }>("SELECT system_identifier::text AS system_identifier FROM pg_control_system()");
    systemIdentifier = control?.system_identifier ?? null;
  } catch {
    // Missing privilege: reported as null and rejected by assertObservedIdentity. Privileges are never widened here.
    systemIdentifier = null;
  }
  let marker: MarkerRow[] | null = null;
  if (base?.marker_exists) {
    const { rows } = await client.query<{ run_id: string; disposable: boolean; container_id: string; database: string }>(
      `SELECT run_id::text AS run_id, disposable, container_id, database FROM public.${MARKER_TABLE}`,
    );
    marker = rows.map((row) => ({ runId: row.run_id, disposable: row.disposable, containerId: row.container_id, database: row.database }));
  }
  return { database: String(base?.database), systemIdentifier, readOnly: base?.read_only === "on", marker };
}

/** Application names of sessions holding this suite's advisory lock. */
export async function observeRunLockHolders(client: QueryClient): Promise<string[]> {
  const { rows } = await client.query<{ application_name: string }>(
    `SELECT a.application_name
       FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.granted
        AND l.classid = $1 AND l.objid = $2 AND l.objsubid = 2`,
    [ADVISORY_LOCK_KEY.classid, ADVISORY_LOCK_KEY.objid],
  );
  return rows.map((row) => row.application_name);
}

/**
 * Full isolated verification (steps 1-8, and 9 as "the lock is held" when
 * `requireLock`). Always closes its own connection. Returns the authorization
 * the setup records for the per-file guard.
 */
export async function verifyIsolatedDatabase(deps: GuardDeps, { requireLock }: { requireLock: boolean }): Promise<IsolatedAuthorization> {
  const { databaseUrl, manifest } = loadIsolatedConfig(deps);
  // 5. provenance, before any connection to the database
  let facts: ContainerFacts;
  try {
    facts = deps.inspectContainer(manifest.container.id);
  } catch {
    throw new TestDbGuardError(`Container ${manifest.container.name} can't be inspected (missing, or Docker unavailable). Refusing to connect.`);
  }
  assertContainerProvenance(manifest, facts);
  // 6. first connection
  const client = deps.createClient({ connectionString: databaseUrl, applicationName: `veterinaria-itest-verify:${manifest.runId}`, readOnly: true });
  client.on("error", () => undefined);
  try {
    try {
      await client.connect();
    } catch {
      throw new TestDbGuardError(`Can't connect to ${manifest.target.host}:${manifest.target.port}/${manifest.target.database}. Refusing to run tests.`);
    }
    // 7-8. identity and marker
    let observed: ObservedIdentity;
    try {
      observed = await observeIdentity(client);
    } catch {
      throw new TestDbGuardError("Identity query failed (connection lost?). Refusing to run tests.");
    }
    assertObservedIdentity(manifest, observed);
    // 9. lock held by this run's global setup
    if (requireLock) {
      let holders: string[];
      try {
        holders = await observeRunLockHolders(client);
      } catch {
        throw new TestDbGuardError("Run lock query failed (connection lost?). Refusing to run tests.");
      }
      assertRunLockHeld(manifest, holders);
    }
  } finally {
    await closeQuietly(client);
  }
  return { profile: "isolated", runId: manifest.runId, database: manifest.target.database, systemIdentifier: manifest.postgres.systemIdentifier, databaseUrl };
}

// ---------------------------------------------------------------------------
// Run lock (global setup)
// ---------------------------------------------------------------------------

export type RunLock = {
  /** Resolves once the lock session is closed (which releases the lock). */
  release: () => Promise<void>;
  /** True if the lock session failed after acquisition (the lock may be gone). */
  lost: () => boolean;
};

/**
 * Takes the run lock on a dedicated session kept open for the whole run.
 * pg_try_advisory_lock is session-scoped: it is released by pg_advisory_unlock,
 * by closing the session, or by the server when the process dies.
 */
export async function acquireRunLock(deps: GuardDeps, authorization: IsolatedAuthorization): Promise<RunLock> {
  const client = deps.createClient({ connectionString: authorization.databaseUrl, applicationName: lockApplicationName(authorization.runId), readOnly: true });
  let lost = false;
  client.on("error", () => {
    lost = true;
  });
  try {
    await client.connect();
    const {
      rows: [row],
    } = await client.query<{ acquired: boolean }>("SELECT pg_try_advisory_lock($1, $2) AS acquired", [ADVISORY_LOCK_KEY.classid, ADVISORY_LOCK_KEY.objid]);
    if (row?.acquired !== true) throw new TestDbGuardError("Another run holds the lock on this database. Refusing to run tests.");
    // Re-check identity on the lock session itself: the lock must be on the verified server.
    const observed = await observeIdentity(client);
    if (observed.database !== authorization.database || observed.systemIdentifier !== authorization.systemIdentifier) {
      throw new TestDbGuardError("The lock session reached a different server or database. Refusing to run tests.");
    }
  } catch (error) {
    await closeQuietly(client);
    if (error instanceof TestDbGuardError) throw error;
    throw new TestDbGuardError("Couldn't acquire the run lock (connection failed). Refusing to run tests.");
  }
  return {
    lost: () => lost,
    release: async () => {
      try {
        await client.query("SELECT pg_advisory_unlock($1, $2)", [ADVISORY_LOCK_KEY.classid, ADVISORY_LOCK_KEY.objid]);
      } catch {
        // Closing the session below releases it anyway.
      }
      await closeQuietly(client);
    },
  };
}

// ---------------------------------------------------------------------------
// Real dependencies (Node, Docker CLI, pg)
// ---------------------------------------------------------------------------

/** Maps `docker inspect` JSON to ContainerFacts. Exported for tests. */
export function toContainerFacts(inspect: unknown): ContainerFacts {
  const entry = Array.isArray(inspect) ? inspect[0] : undefined;
  if (!entry || typeof entry !== "object") throw new TestDbGuardError("docker inspect returned no container.");
  const value = entry as {
    Id?: string;
    Name?: string;
    Image?: string;
    State?: { Running?: boolean };
    Config?: { Labels?: Record<string, string> | null };
    HostConfig?: { PortBindings?: Record<string, { HostIp: string; HostPort: string }[] | null> | null; Tmpfs?: Record<string, string> | null; RestartPolicy?: { Name?: string } };
    Mounts?: unknown[];
  };
  return {
    id: value.Id ?? "",
    name: value.Name ?? "",
    imageId: value.Image ?? "",
    running: value.State?.Running === true,
    labels: value.Config?.Labels ?? {},
    portBindings: (value.HostConfig?.PortBindings?.["5432/tcp"] ?? []).map((binding) => ({ hostIp: binding.HostIp, hostPort: binding.HostPort })),
    mounts: Array.isArray(value.Mounts) ? value.Mounts.length : 0,
    tmpfsPaths: Object.keys(value.HostConfig?.Tmpfs ?? {}),
    restartPolicy: value.HostConfig?.RestartPolicy?.Name ?? "",
  };
}

/** Default dependencies: the repository root, dotenv, the Docker CLI and the JavaScript pg client. */
export async function realGuardDeps(repositoryRoot: string): Promise<GuardDeps> {
  if (process.env.NODE_PG_FORCE_NATIVE !== undefined) throw new TestDbGuardError("NODE_PG_FORCE_NATIVE is set; only the JavaScript pg client is supported.");
  const [{ readFileSync }, { join }, { execFileSync }, { parse }, { default: pg }] = await Promise.all([
    import("node:fs"),
    import("node:path"),
    import("node:child_process"),
    import("dotenv"),
    import("pg"),
  ]);
  return {
    env: process.env,
    readFile: (relativePath) => readFileSync(join(repositoryRoot, relativePath), "utf8"),
    parseEnv: (contents) => parse(contents),
    inspectContainer: (containerId) =>
      toContainerFacts(JSON.parse(execFileSync("docker", ["inspect", "--type", "container", containerId], { encoding: "utf8", timeout: 15_000, windowsHide: true }))),
    createClient: ({ connectionString, applicationName, readOnly }) => {
      const client: Client = new pg.Client({
        connectionString,
        application_name: applicationName,
        ...(readOnly ? { options: "-c default_transaction_read_only=on" } : {}),
        connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
        query_timeout: CONNECT_TIMEOUT_MS,
        statement_timeout: CONNECT_TIMEOUT_MS,
      });
      return client as unknown as QueryClient;
    },
  };
}
