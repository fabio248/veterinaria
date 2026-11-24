/**
 * Pure checks of the PostgreSQL test-target contract (src/test/test-db-profile.ts).
 * No database, no Docker, no network: only validators.
 */
import { describe, expect, it } from "vitest";
import {
  assertContainerProvenance,
  assertIsolatedProfileSelection,
  assertIsolatedTarget,
  assertLegacyProfileSelection,
  assertManifestMatchesTarget,
  assertObservedIdentity,
  assertRunLockHeld,
  type ConfigTargetObservation,
  configTargetUnchanged,
  type ContainerFacts,
  inheritedRedirectVariables,
  isLegacyTarget,
  LABEL_DATABASE,
  LABEL_PURPOSE,
  LABEL_PURPOSE_VALUE,
  LABEL_RUN_ID,
  lockApplicationName,
  type ObservedIdentity,
  parseRunManifest,
  parseTestDbProfile,
  type RunManifest,
  TestDbGuardError,
  withMigrationTarget,
} from "./test-db-profile";

const TOKEN = "a1b2c3d4e5f6";
const DB = `veterinaria_itest_${TOKEN}`;
const PORT = 5441;
const URL_OK = `postgresql://itest_user:synthetic-pw@127.0.0.1:${PORT}/${DB}?schema=public`;
const RUN_ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";
const CONTAINER_ID = "a".repeat(64);

function manifestJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    profile: "isolated",
    runId: RUN_ID,
    createdAt: "2026-11-17T04:00:00.000Z",
    container: { id: CONTAINER_ID, name: `veterinaria-itest-${TOKEN}`, imageId: `sha256:${"b".repeat(64)}` },
    postgres: { systemIdentifier: "7708981660902809641", serverVersion: "17.12" },
    target: { host: "127.0.0.1", port: PORT, database: DB },
    provenance: { tool: "scripts/prepare-isolated-test-db.mts", identitySource: "docker-exec-local-socket", migrations: 6 },
    ...overrides,
  };
}
const MANIFEST: RunManifest = parseRunManifest(manifestJson());

function facts(overrides: Partial<ContainerFacts> = {}): ContainerFacts {
  return {
    id: CONTAINER_ID,
    name: `/veterinaria-itest-${TOKEN}`,
    imageId: `sha256:${"b".repeat(64)}`,
    running: true,
    labels: { [LABEL_RUN_ID]: RUN_ID, [LABEL_DATABASE]: DB, [LABEL_PURPOSE]: LABEL_PURPOSE_VALUE },
    portBindings: [{ hostIp: "127.0.0.1", hostPort: String(PORT) }],
    mounts: 0,
    tmpfsPaths: ["/var/lib/postgresql/data"],
    restartPolicy: "no",
    ...overrides,
  };
}

function observed(overrides: Partial<ObservedIdentity> = {}): ObservedIdentity {
  return {
    database: DB,
    systemIdentifier: "7708981660902809641",
    readOnly: true,
    marker: [{ runId: RUN_ID, disposable: true, containerId: CONTAINER_ID, database: DB }],
    ...overrides,
  };
}

describe("profile selection", () => {
  it("rejects a missing or unknown profile (no default for the isolated scripts, no 'skip' value)", () => {
    expect(() => parseTestDbProfile(undefined, "x")).toThrow(/missing/);
    expect(() => parseTestDbProfile("", "x")).toThrow(/missing/);
    for (const value of ["off", "skip", "unsafe", "ISOLATED", "none"]) expect(() => parseTestDbProfile(value, "x")).toThrow(/Unknown/);
    expect(parseTestDbProfile("isolated", "x")).toBe("isolated");
  });

  it("isolated: must be selected in its file and not contradicted by the environment", () => {
    expect(() => assertIsolatedProfileSelection(undefined, undefined)).toThrow(/missing/);
    expect(() => assertIsolatedProfileSelection("legacy", undefined)).toThrow(/require "isolated"/);
    expect(() => assertIsolatedProfileSelection("isolated", "legacy")).toThrow(/Contradictory/);
    expect(() => assertIsolatedProfileSelection("isolated", undefined)).not.toThrow();
    expect(() => assertIsolatedProfileSelection("isolated", "isolated")).not.toThrow();
  });

  it("legacy: neither .env.test nor the environment can switch to another profile", () => {
    expect(() => assertLegacyProfileSelection(undefined, undefined)).not.toThrow();
    expect(() => assertLegacyProfileSelection("legacy", "legacy")).not.toThrow();
    expect(() => assertLegacyProfileSelection("isolated", undefined)).toThrow(/only accept "legacy"/);
    expect(() => assertLegacyProfileSelection(undefined, "isolated")).toThrow(/Contradictory/);
  });
});

describe("isolated destination", () => {
  it("accepts a loopback itest database in the reserved range with explicit credentials", () => {
    expect(assertIsolatedTarget(URL_OK).database).toBe(DB);
  });

  it("rejects a missing or malformed URL", () => {
    expect(() => assertIsolatedTarget(undefined)).toThrow(TestDbGuardError);
    expect(() => assertIsolatedTarget("not a url")).toThrow(/missing or isn't a valid URL/);
  });

  it("rejects remote and non-literal hosts", () => {
    for (const host of ["db.example.com", "10.0.0.5", "localhost", "0.0.0.0", "[::1]"]) {
      expect(() => assertIsolatedTarget(URL_OK.replace("127.0.0.1", host))).toThrow(/host/);
    }
  });

  it("rejects protected, reserved and out-of-range ports, and a missing port", () => {
    for (const port of [5433, 5434, 5435, 5436]) expect(() => assertIsolatedTarget(URL_OK.replace(`:${PORT}/`, `:${port}/`))).toThrow(/protected\/reserved port/);
    expect(() => assertIsolatedTarget(URL_OK.replace(`:${PORT}/`, ":5432/"))).toThrow(/outside/);
    expect(() => assertIsolatedTarget(URL_OK.replace(`:${PORT}/`, "/"))).toThrow(/no explicit port/);
  });

  it("rejects every protected database name and anything that isn't veterinaria_itest_<token>", () => {
    for (const name of ["mydb", "veterinaria_test", "veterinaria_e2e", "veterinaria_e2e_security", "MYDB"]) {
      expect(() => assertIsolatedTarget(URL_OK.replace(DB, name))).toThrow(/protected database/);
    }
    for (const name of ["postgres", "veterinaria_itest_", "veterinaria_itest_x", "veterinaria_itest_UPPER123"]) {
      expect(() => assertIsolatedTarget(URL_OK.replace(DB, name))).toThrow(/isn't veterinaria_itest_/);
    }
  });

  it("rejects connection parameters other than schema=public, and missing credentials", () => {
    expect(() => assertIsolatedTarget(`${URL_OK}&host=10.0.0.5`)).toThrow(/query parameters "host"/);
    expect(() => assertIsolatedTarget(URL_OK.replace("schema=public", "schema=other"))).toThrow(/schema "other"/);
    expect(() => assertIsolatedTarget(URL_OK.replace("itest_user:synthetic-pw@", ""))).toThrow(/explicit user and password/);
  });

  it("never echoes the password", () => {
    let message = "";
    try {
      assertIsolatedTarget(URL_OK.replace("127.0.0.1", "evil.example"));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/host "evil.example"/);
    expect(message).not.toContain("synthetic-pw");
  });

  it("recognizes the legacy target exactly", () => {
    expect(isLegacyTarget("postgresql://u:p@127.0.0.1:5433/veterinaria_test")).toBe(true);
    expect(isLegacyTarget("postgresql://u:p@127.0.0.1:5433/mydb")).toBe(false);
    expect(isLegacyTarget(URL_OK)).toBe(false);
  });
});

describe("run manifest", () => {
  it("accepts a well-formed manifest", () => {
    expect(MANIFEST.runId).toBe(RUN_ID);
  });

  it("rejects altered or incomplete manifests", () => {
    expect(() => parseRunManifest(null)).toThrow(/JSON object/);
    expect(() => parseRunManifest(manifestJson({ version: 2 }))).toThrow(/version/);
    expect(() => parseRunManifest(manifestJson({ profile: "legacy" }))).toThrow(/profile/);
    expect(() => parseRunManifest(manifestJson({ runId: "not-a-uuid" }))).toThrow(/runId/);
    expect(() => parseRunManifest(manifestJson({ extra: 1 }))).toThrow(/exactly the keys/);
    const missing = manifestJson();
    delete missing.provenance;
    expect(() => parseRunManifest(missing)).toThrow(/exactly the keys/);
    expect(() => parseRunManifest(manifestJson({ container: { id: "abc", name: `veterinaria-itest-${TOKEN}`, imageId: `sha256:${"b".repeat(64)}` } }))).toThrow(/container.id/);
    expect(() => parseRunManifest(manifestJson({ target: { host: "127.0.0.1", port: 5433, database: DB } }))).toThrow(/target.port/);
    expect(() => parseRunManifest(manifestJson({ target: { host: "127.0.0.1", port: PORT, database: "veterinaria_test" } }))).toThrow(/target.database/);
    expect(() => parseRunManifest(manifestJson({ container: { id: CONTAINER_ID, name: "veterinaria-itest-zzzzzzzzzzzz", imageId: `sha256:${"b".repeat(64)}` } }))).toThrow(/share the run token/);
  });

  it("rejects anything that looks like a secret or a connection string", () => {
    expect(() => parseRunManifest(manifestJson({ createdAt: "postgresql://u:p@h/db" }))).toThrow(/secret or URL/);
    expect(() => parseRunManifest(manifestJson({ postgres: { systemIdentifier: "1", serverVersion: "password" } }))).toThrow(/secret or URL/);
  });

  it("requires DATABASE_URL to name exactly the manifest's target", () => {
    expect(() => assertManifestMatchesTarget(MANIFEST, URL_OK)).not.toThrow();
    expect(() => assertManifestMatchesTarget(MANIFEST, URL_OK.replace(`:${PORT}/`, ":5442/"))).toThrow(/port/);
    expect(() => assertManifestMatchesTarget(MANIFEST, URL_OK.replace(DB, "veterinaria_itest_ffffffffffff"))).toThrow(/database/);
  });
});

describe("container provenance", () => {
  it("accepts the manifest's container", () => {
    expect(() => assertContainerProvenance(MANIFEST, facts())).not.toThrow();
  });

  it.each([
    ["a different container", { id: "c".repeat(64) }, /container id/],
    ["a different name", { name: "/veterinaria-db-1" }, /container name/],
    ["a different image", { imageId: `sha256:${"d".repeat(64)}` }, /image id/],
    ["a stopped container", { running: false }, /not running/],
    ["another run's label", { labels: { [LABEL_RUN_ID]: "x", [LABEL_DATABASE]: DB, [LABEL_PURPOSE]: LABEL_PURPOSE_VALUE } }, /label/],
    ["a public binding", { portBindings: [{ hostIp: "0.0.0.0", hostPort: String(PORT) }] }, /port binding/],
    ["two bindings", { portBindings: [{ hostIp: "127.0.0.1", hostPort: String(PORT) }, { hostIp: "::", hostPort: String(PORT) }] }, /port binding/],
    ["persistent mounts", { mounts: 1 }, /persistent mounts/],
    ["data not on tmpfs", { tmpfsPaths: [] }, /tmpfs/],
    ["a restart policy", { restartPolicy: "always" }, /restart policy/],
  ])("rejects %s", (_label, override, message) => {
    expect(() => assertContainerProvenance(MANIFEST, facts(override as Partial<ContainerFacts>))).toThrow(message);
  });
});

describe("observed identity and marker", () => {
  it("accepts the prepared database", () => {
    expect(() => assertObservedIdentity(MANIFEST, observed())).not.toThrow();
  });

  it.each([
    ["a different system_identifier", { systemIdentifier: "1" }, /system_identifier differs/],
    ["an unreadable system_identifier (privileges)", { systemIdentifier: null }, /system_identifier unavailable/],
    ["a different database", { database: "veterinaria_itest_ffffffffffff" }, /server reports database/],
    ["a protected database", { database: "mydb" }, /protected database/],
    ["a writable verification session", { readOnly: false }, /read-only/],
    ["a missing marker table", { marker: null }, /marker table _itest_identity missing/],
    ["an empty marker table", { marker: [] }, /0 rows/],
    ["two marker rows", { marker: [observed().marker![0], observed().marker![0]] }, /2 rows/],
    ["another run's marker", { marker: [{ runId: "x", disposable: true, containerId: CONTAINER_ID, database: DB }] }, /marker run_id/],
    ["a non-disposable marker", { marker: [{ runId: RUN_ID, disposable: false, containerId: CONTAINER_ID, database: DB }] }, /disposable/],
    ["a marker from another container", { marker: [{ runId: RUN_ID, disposable: true, containerId: "e".repeat(64), database: DB }] }, /marker container_id/],
    ["a marker for another database", { marker: [{ runId: RUN_ID, disposable: true, containerId: CONTAINER_ID, database: "x" }] }, /marker database/],
  ])("rejects %s", (_label, override, message) => {
    expect(() => assertObservedIdentity(MANIFEST, observed(override as Partial<ObservedIdentity>))).toThrow(message);
  });
});

describe("run lock", () => {
  it("requires exactly this run's lock session", () => {
    expect(() => assertRunLockHeld(MANIFEST, [lockApplicationName(RUN_ID)])).not.toThrow();
    expect(() => assertRunLockHeld(MANIFEST, [])).toThrow(/isn't held/);
    expect(() => assertRunLockHeld(MANIFEST, [lockApplicationName("other-run")])).toThrow(/another session/);
    expect(() => assertRunLockHeld(MANIFEST, [lockApplicationName(RUN_ID), lockApplicationName(RUN_ID)])).toThrow(/another session/);
  });
});

describe("migration target (A1: DATABASE_URL_UNPOOLED)", () => {
  const MYDB = "postgresql://dev:dev@127.0.0.1:5433/mydb";
  const TESTDB = "postgresql://dev:dev@127.0.0.1:5433/veterinaria_test";
  const OK: ConfigTargetObservation = { given: URL_OK, givenUnpooled: URL_OK, resolved: URL_OK, afterDatabaseUrl: URL_OK, afterUnpooled: URL_OK };

  it("refuses inherited variables that could redirect the CLI, in any letter case", () => {
    expect(inheritedRedirectVariables({ DATABASE_URL_UNPOOLED: MYDB, PATH: "x" })).toEqual(["DATABASE_URL_UNPOOLED"]);
    expect(inheritedRedirectVariables({ database_url_unpooled: TESTDB })).toEqual(["database_url_unpooled"]);
    expect(inheritedRedirectVariables({ Database_Url_Unpooled: MYDB })).toEqual(["Database_Url_Unpooled"]);
    expect(inheritedRedirectVariables({ DATABASE_URL_UNPOOLED: "" })).toEqual(["DATABASE_URL_UNPOOLED"]);
    expect(
      inheritedRedirectVariables({ database_url: MYDB, DOTENV_CONFIG_OVERRIDE: "true", test_db_profile: "isolated", NODE_PG_FORCE_NATIVE: "1" }),
    ).toHaveLength(4);
    expect(inheritedRedirectVariables({ PATH: "x", SystemRoot: "y", DATABASE_URL_POOLED: "z" })).toEqual([]);
  });

  it("points both datasource variables at the isolated URL and drops other spellings of them", () => {
    expect(withMigrationTarget({ Path: "x", DATABASE_URL_UNPOOLED: MYDB, database_url_unpooled: TESTDB, Database_Url: MYDB }, URL_OK)).toEqual({
      Path: "x",
      DATABASE_URL: URL_OK,
      DATABASE_URL_UNPOOLED: URL_OK,
    });
    expect(withMigrationTarget({}, URL_OK)).toEqual({ DATABASE_URL: URL_OK, DATABASE_URL_UNPOOLED: URL_OK });
  });

  it("accepts only both variables naming the isolated URL, resolved and left unchanged", () => {
    expect(configTargetUnchanged(OK)).toBe(true);
  });

  it.each<[string, Partial<ConfigTargetObservation>]>([
    ["a .env UNPOOLED makes prisma.config.ts resolve to mydb", { resolved: MYDB }],
    ["a .env UNPOOLED makes prisma.config.ts resolve to veterinaria_test", { resolved: TESTDB }],
    ["prisma.config.ts resolves to nothing", { resolved: undefined }],
    ["loading the config changed UNPOOLED (dotenv override to mydb)", { afterUnpooled: MYDB }],
    ["loading the config changed DATABASE_URL (to veterinaria_test)", { afterDatabaseUrl: TESTDB }],
    ["loading the config removed UNPOOLED", { afterUnpooled: undefined }],
    ["UNPOOLED wasn't set before loading", { givenUnpooled: undefined }],
    ["UNPOOLED named mydb before loading", { givenUnpooled: MYDB, resolved: MYDB, afterUnpooled: MYDB }],
    ["UNPOOLED was empty before loading", { givenUnpooled: "" }],
    ["no DATABASE_URL", { given: undefined }],
    ["an empty DATABASE_URL and UNPOOLED", { given: "", givenUnpooled: "", resolved: "", afterDatabaseUrl: "", afterUnpooled: "" }],
  ])("refuses: %s", (_label, change) => {
    expect(configTargetUnchanged({ ...OK, ...change })).toBe(false);
  });
});
