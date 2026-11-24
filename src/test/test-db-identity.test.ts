/**
 * The isolated verification sequence (src/test/test-db-identity.ts) with test
 * doubles: no Docker, no PostgreSQL, no network. Checks the ORDER of the
 * barriers (nothing connects before the configuration, destination, manifest
 * and container provenance pass), the identity and lock checks, and that every
 * opened connection is closed, also on failure.
 */
import { describe, expect, it } from "vitest";
import {
  acquireRunLock,
  type GuardDeps,
  loadIsolatedConfig,
  type QueryClient,
  toContainerFacts,
  verifyIsolatedDatabase,
} from "./test-db-identity";
import {
  type ContainerFacts,
  ISOLATED_ENV_FILE,
  LABEL_DATABASE,
  LABEL_PURPOSE,
  LABEL_PURPOSE_VALUE,
  LABEL_RUN_ID,
  lockApplicationName,
  MANIFEST_FILE,
  TestDbGuardError,
} from "./test-db-profile";

const TOKEN = "a1b2c3d4e5f6";
const DB = `veterinaria_itest_${TOKEN}`;
const PORT = 5441;
const URL_OK = `postgresql://itest_user:synthetic-pw@127.0.0.1:${PORT}/${DB}?schema=public`;
const RUN_ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const CONTAINER_ID = "a".repeat(64);
const SYSID = "7708981660902809641";

const MANIFEST = {
  version: 1,
  profile: "isolated",
  runId: RUN_ID,
  createdAt: "2026-11-17T04:00:00.000Z",
  container: { id: CONTAINER_ID, name: `veterinaria-itest-${TOKEN}`, imageId: `sha256:${"b".repeat(64)}` },
  postgres: { systemIdentifier: SYSID, serverVersion: "17.12" },
  target: { host: "127.0.0.1", port: PORT, database: DB },
  provenance: { tool: "scripts/prepare-isolated-test-db.mts", identitySource: "docker-exec-local-socket", migrations: 6 },
};

const FACTS: ContainerFacts = {
  id: CONTAINER_ID,
  name: `/veterinaria-itest-${TOKEN}`,
  imageId: `sha256:${"b".repeat(64)}`,
  running: true,
  labels: { [LABEL_RUN_ID]: RUN_ID, [LABEL_DATABASE]: DB, [LABEL_PURPOSE]: LABEL_PURPOSE_VALUE },
  portBindings: [{ hostIp: "127.0.0.1", hostPort: String(PORT) }],
  mounts: 0,
  tmpfsPaths: ["/var/lib/postgresql/data"],
  restartPolicy: "no",
};

type ServerState = {
  database?: string;
  sysid?: string | null;
  readOnly?: boolean;
  marker?: { run_id: string; disposable: boolean; container_id: string; database: string }[] | null;
  lockHolders?: string[];
  lockAvailable?: boolean;
  failConnect?: boolean;
  failOnQuery?: number;
};

/** A scripted stand-in for pg.Client. */
class FakeClient implements QueryClient {
  connected = false;
  ended = false;
  queries: string[] = [];
  private errorListener: ((error: Error) => void) | undefined;
  constructor(
    private readonly state: ServerState,
    readonly options: { connectionString: string; applicationName: string; readOnly: boolean },
  ) {}
  async connect() {
    if (this.state.failConnect) throw new Error("ECONNREFUSED");
    this.connected = true;
  }
  async query<Row extends object>(text: string): Promise<{ rows: Row[] }> {
    if (!this.connected) throw new Error("query before connect");
    this.queries.push(text);
    if (this.state.failOnQuery !== undefined && this.queries.length >= this.state.failOnQuery) throw new Error("Connection terminated unexpectedly");
    const s = this.state;
    const rows = (value: object[]) => ({ rows: value as Row[] });
    if (text.includes("current_database()")) {
      return rows([{ database: s.database ?? DB, read_only: (s.readOnly ?? true) ? "on" : "off", marker_exists: s.marker !== null }]);
    }
    if (text.includes("pg_control_system()")) {
      if (s.sysid === null) throw new Error("permission denied for function pg_control_system");
      return rows([{ system_identifier: s.sysid ?? SYSID }]);
    }
    if (text.includes("_itest_identity")) return rows(s.marker ?? [{ run_id: RUN_ID, disposable: true, container_id: CONTAINER_ID, database: DB }]);
    if (text.includes("pg_locks")) return rows((s.lockHolders ?? [lockApplicationName(RUN_ID)]).map((name) => ({ application_name: name })));
    if (text.includes("pg_try_advisory_lock")) return rows([{ acquired: s.lockAvailable ?? true }]);
    if (text.includes("pg_advisory_unlock")) return rows([{}]);
    throw new Error(`unexpected query: ${text}`);
  }
  async end() {
    this.ended = true;
  }
  on(_event: "error", listener: (error: Error) => void) {
    this.errorListener = listener;
    return this;
  }
  emitError() {
    this.errorListener?.(new Error("socket hang up"));
  }
}

function makeDeps(options: { files?: Record<string, string | undefined>; env?: Record<string, string | undefined>; facts?: ContainerFacts | null; server?: ServerState } = {}) {
  const calls: string[] = [];
  const clients: FakeClient[] = [];
  const files: Record<string, string | undefined> = {
    [ISOLATED_ENV_FILE]: `DATABASE_URL=${URL_OK}\nTEST_DB_PROFILE=isolated\n`,
    [MANIFEST_FILE]: JSON.stringify(MANIFEST),
    ...options.files,
  };
  const deps: GuardDeps = {
    env: options.env ?? {},
    readFile: (path) => {
      calls.push(`read:${path}`);
      const value = files[path];
      if (value === undefined) throw new Error("ENOENT");
      return value;
    },
    parseEnv: (contents) => Object.fromEntries(contents.split("\n").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])),
    inspectContainer: (id) => {
      calls.push(`inspect:${id}`);
      if (options.facts === null) throw new Error("No such container");
      return options.facts ?? FACTS;
    },
    createClient: (clientOptions) => {
      calls.push(`client:${clientOptions.applicationName}`);
      const client = new FakeClient(options.server ?? {}, clientOptions);
      clients.push(client);
      return client;
    },
  };
  return { deps, calls, clients };
}

describe("configuration barriers (no Docker, no connection)", () => {
  it("refuses to run without preparation: no isolated.env", async () => {
    const { deps, calls } = makeDeps({ files: { [ISOLATED_ENV_FILE]: undefined } });
    await expect(verifyIsolatedDatabase(deps, { requireLock: true })).rejects.toThrow(/isolated.env is missing/);
    expect(calls.some((call) => call.startsWith("inspect") || call.startsWith("client"))).toBe(false);
  });

  it("refuses a missing or altered manifest", async () => {
    for (const manifest of [undefined, "{not json", JSON.stringify({ ...MANIFEST, runId: "x" }), JSON.stringify({ ...MANIFEST, target: { ...MANIFEST.target, port: 5442 } })]) {
      const { deps, calls } = makeDeps({ files: { [MANIFEST_FILE]: manifest } });
      await expect(verifyIsolatedDatabase(deps, { requireLock: false })).rejects.toThrow(TestDbGuardError);
      expect(calls.some((call) => call.startsWith("client"))).toBe(false);
    }
  });

  it("refuses an unknown or contradicted profile", () => {
    expect(() => loadIsolatedConfig(makeDeps({ files: { [ISOLATED_ENV_FILE]: `DATABASE_URL=${URL_OK}\nTEST_DB_PROFILE=off\n` } }).deps)).toThrow(/Unknown/);
    expect(() => loadIsolatedConfig(makeDeps({ files: { [ISOLATED_ENV_FILE]: `DATABASE_URL=${URL_OK}\n` } }).deps)).toThrow(/missing/);
    expect(() => loadIsolatedConfig(makeDeps({ env: { TEST_DB_PROFILE: "legacy" } }).deps)).toThrow(/Contradictory TEST_DB_PROFILE/);
  });

  it("refuses contradictory variables (inherited DATABASE_URL) and extra keys", () => {
    expect(() => loadIsolatedConfig(makeDeps({ env: { DATABASE_URL: "postgresql://u:p@127.0.0.1:5433/mydb" } }).deps)).toThrow(/Contradictory DATABASE_URL/);
    expect(() => loadIsolatedConfig(makeDeps({ files: { [ISOLATED_ENV_FILE]: `DATABASE_URL=${URL_OK}\nTEST_DB_PROFILE=isolated\nPGHOST=10.0.0.5\n` } }).deps)).toThrow(/may only define/);
  });

  it("refuses a protected destination before reading the manifest", () => {
    const { deps, calls } = makeDeps({ files: { [ISOLATED_ENV_FILE]: `DATABASE_URL=${URL_OK.replace(`:${PORT}/${DB}`, ":5433/mydb")}\nTEST_DB_PROFILE=isolated\n` } });
    expect(() => loadIsolatedConfig(deps)).toThrow(/protected/);
    expect(calls).not.toContain(`read:${MANIFEST_FILE}`);
  });
});

describe("provenance before the first connection", () => {
  it("never connects if the container is missing or isn't the manifest's", async () => {
    for (const facts of [null, { ...FACTS, id: "c".repeat(64) }, { ...FACTS, portBindings: [{ hostIp: "0.0.0.0", hostPort: String(PORT) }] }]) {
      const { deps, calls } = makeDeps({ facts });
      await expect(verifyIsolatedDatabase(deps, { requireLock: false })).rejects.toThrow(TestDbGuardError);
      expect(calls.some((call) => call.startsWith("client"))).toBe(false);
    }
  });
});

describe("identity over the connection", () => {
  it("authorizes the prepared database and closes its connection", async () => {
    const { deps, clients } = makeDeps();
    const authorization = await verifyIsolatedDatabase(deps, { requireLock: true });
    expect(authorization).toMatchObject({ profile: "isolated", runId: RUN_ID, database: DB, systemIdentifier: SYSID });
    expect(clients).toHaveLength(1);
    expect(clients[0].options.readOnly).toBe(true);
    expect(clients[0].ended).toBe(true);
  });

  it.each([
    ["a different system_identifier", { sysid: "1" }, /system_identifier differs/],
    ["no privilege to read system_identifier", { sysid: null }, /system_identifier unavailable/],
    ["a missing marker", { marker: null }, /marker table/],
    ["an inconsistent marker", { marker: [{ run_id: "x", disposable: true, container_id: CONTAINER_ID, database: DB }] }, /marker run_id/],
    ["another database behind the URL", { database: "mydb" }, /protected database/],
    ["a writable session", { readOnly: false }, /read-only/],
  ])("rejects %s and closes the connection", async (_label, server, message) => {
    const { deps, clients } = makeDeps({ server: server as ServerState });
    await expect(verifyIsolatedDatabase(deps, { requireLock: false })).rejects.toThrow(message);
    expect(clients.every((client) => client.ended)).toBe(true);
  });

  it("fails closed when the connection is refused or lost mid-check", async () => {
    for (const server of [{ failConnect: true }, { failOnQuery: 1 }, { failOnQuery: 2 }]) {
      const { deps, clients } = makeDeps({ server });
      await expect(verifyIsolatedDatabase(deps, { requireLock: true })).rejects.toThrow(TestDbGuardError);
      expect(clients.every((client) => client.ended)).toBe(true);
    }
  });

  it("a worker without the run lock (global setup missing or lost) is refused", async () => {
    for (const lockHolders of [[], [lockApplicationName("another-run")]]) {
      const { deps } = makeDeps({ server: { lockHolders } });
      await expect(verifyIsolatedDatabase(deps, { requireLock: true })).rejects.toThrow(/Run lock/);
    }
  });
});

describe("run lock", () => {
  const authorization = { profile: "isolated" as const, runId: RUN_ID, database: DB, systemIdentifier: SYSID, databaseUrl: URL_OK };

  it("takes the lock on a dedicated session named after the run and releases it", async () => {
    const { deps, clients } = makeDeps();
    const lock = await acquireRunLock(deps, authorization);
    expect(clients[0].options.applicationName).toBe(lockApplicationName(RUN_ID));
    expect(clients[0].ended).toBe(false); // kept open for the whole run
    await lock.release();
    expect(clients[0].queries.some((query) => query.includes("pg_advisory_unlock"))).toBe(true);
    expect(clients[0].ended).toBe(true);
  });

  it("a second simultaneous run is refused and its session closed", async () => {
    const { deps, clients } = makeDeps({ server: { lockAvailable: false } });
    await expect(acquireRunLock(deps, authorization)).rejects.toThrow(/Another run holds the lock/);
    expect(clients[0].ended).toBe(true);
  });

  it("refuses a lock taken on a different server", async () => {
    const { deps } = makeDeps({ server: { sysid: "1" } });
    await expect(acquireRunLock(deps, authorization)).rejects.toThrow(/different server/);
  });

  it("reports a lock session lost during the run", async () => {
    const { deps, clients } = makeDeps();
    const lock = await acquireRunLock(deps, authorization);
    expect(lock.lost()).toBe(false);
    clients[0].emitError();
    expect(lock.lost()).toBe(true);
    await lock.release();
  });
});

describe("docker inspect mapping", () => {
  it("maps the fields the provenance check uses", () => {
    const facts = toContainerFacts([
      {
        Id: CONTAINER_ID,
        Name: `/veterinaria-itest-${TOKEN}`,
        Image: `sha256:${"b".repeat(64)}`,
        State: { Running: true },
        Config: { Labels: FACTS.labels },
        HostConfig: { PortBindings: { "5432/tcp": [{ HostIp: "127.0.0.1", HostPort: String(PORT) }] }, Tmpfs: { "/var/lib/postgresql/data": "rw" }, RestartPolicy: { Name: "no" } },
        Mounts: [],
      },
    ]);
    expect(facts).toEqual(FACTS);
    expect(() => toContainerFacts([])).toThrow(/no container/);
  });
});
