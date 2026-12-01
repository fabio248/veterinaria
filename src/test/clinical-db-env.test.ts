/** Unit tests for the clinical test-database guard. No database involved. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  assertClinicalTestDatabase,
  databaseName,
  describeDatabaseTarget,
  loadClinicalTestEnv,
  readClinicalTestEnv,
} from "./clinical-db-env";

// Synthetic URLs; nothing here connects anywhere.
const DEV_URL = "postgresql://dev:dev@127.0.0.1:5433/mydb?schema=public";
const TEST_URL = "postgresql://dev:dev@127.0.0.1:5433/veterinaria_test?schema=public";

const dir = mkdtempSync(join(tmpdir(), "clinical-db-env-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function envFile(name: string, contents: string) {
  const path = join(dir, name);
  writeFileSync(path, contents);
  return path;
}

describe("databaseName / describeDatabaseTarget", () => {
  it("extracts the target from a Postgres URL, without credentials", () => {
    expect(databaseName(TEST_URL)).toBe("veterinaria_test");
    expect(describeDatabaseTarget(TEST_URL)).toBe("127.0.0.1:5433/veterinaria_test");
    expect(describeDatabaseTarget("postgresql://u:s3cret@db.example.com/prod")).toBe("db.example.com:(default port)/prod");
  });

  it("handles missing or invalid URLs", () => {
    expect(databaseName(undefined)).toBeNull();
    expect(databaseName("not a url")).toBeNull();
    expect(databaseName("postgresql://dev:dev@127.0.0.1:5433/")).toBeNull();
    expect(describeDatabaseTarget("not a url")).toBe("no valid database URL");
  });
});

describe("assertClinicalTestDatabase", () => {
  it.each([
    TEST_URL,
    "postgresql://dev:dev@127.0.0.1:5433/veterinaria_test",
    "postgres://dev:dev@127.0.0.1:5433/veterinaria_test?schema=public",
  ])("accepts %s", (url) => {
    expect(() => assertClinicalTestDatabase(url)).not.toThrow();
  });

  it.each([
    [DEV_URL, /database "mydb"/],
    ["postgresql://dev:dev@127.0.0.1:5433/veterinaria_test_old", /database "veterinaria_test_old"/],
    ["postgresql://dev:dev@127.0.0.1:5433/VETERINARIA_TEST", /database "VETERINARIA_TEST"/],
    ["postgresql://dev:dev@localhost:5433/veterinaria_test", /host "localhost"/],
    ["postgresql://dev:dev@10.0.0.5:5433/veterinaria_test", /host "10\.0\.0\.5"/],
    ["postgresql://dev:dev@db.railway.internal:5433/veterinaria_test", /host "db\.railway\.internal"/],
    ["postgresql://dev:dev@127.0.0.1:5432/veterinaria_test", /port "5432"/],
    ["postgresql://dev:dev@127.0.0.1/veterinaria_test", /port "\(default\)"/],
    ["postgresql://dev:dev@127.0.0.1:5433/veterinaria_test?host=10.0.0.5", /query parameters "host"/],
    ["postgresql://dev:dev@127.0.0.1:5433/veterinaria_test?schema=public&port=5432", /query parameters "port"/],
    ["mysql://dev:dev@127.0.0.1:5433/veterinaria_test", /protocol "mysql:"/],
    [undefined, /isn't a valid URL/],
  ])("rejects %s", (url, reason) => {
    expect(() => assertClinicalTestDatabase(url)).toThrow(/only run against 127\.0\.0\.1:5433\/veterinaria_test/);
    expect(() => assertClinicalTestDatabase(url)).toThrow(reason);
  });

  it("never echoes credentials", () => {
    expect(() => assertClinicalTestDatabase("postgresql://user:s3cret@db:5432/mydb")).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("s3cret") }),
    );
  });
});

describe("readClinicalTestEnv / loadClinicalTestEnv", () => {
  it("overrides a development DATABASE_URL already in the environment", () => {
    const env: Record<string, string | undefined> = { DATABASE_URL: DEV_URL };
    loadClinicalTestEnv(envFile("ok.env", `DATABASE_URL="${TEST_URL}"\n`), env);
    expect(describeDatabaseTarget(env.DATABASE_URL)).toBe("127.0.0.1:5433/veterinaria_test");
  });

  it("removes inherited PG* variables that could redirect the connection", () => {
    const env: Record<string, string | undefined> = {
      DATABASE_URL: DEV_URL,
      PGHOST: "10.0.0.5",
      PGPORT: "5432",
      PGDATABASE: "mydb",
      PGSERVICE: "prod",
      OTHER: "kept",
    };
    loadClinicalTestEnv(envFile("ok-pg.env", `DATABASE_URL=${TEST_URL}\n`), env);
    expect(env).toEqual({ DATABASE_URL: TEST_URL, OTHER: "kept" });
  });

  it("handles a UTF-8 BOM at the start of the file", () => {
    const env: Record<string, string | undefined> = { DATABASE_URL: DEV_URL };
    loadClinicalTestEnv(envFile("bom.env", `${String.fromCharCode(0xfeff)}DATABASE_URL=${TEST_URL}\n`), env);
    expect(databaseName(env.DATABASE_URL)).toBe("veterinaria_test");
  });

  it("fails if the file points elsewhere, leaving the environment untouched", () => {
    const env: Record<string, string | undefined> = { DATABASE_URL: DEV_URL, PGHOST: "x" };
    expect(() => loadClinicalTestEnv(envFile("dev.env", `DATABASE_URL=${DEV_URL}\n`), env)).toThrow(/"mydb"/);
    expect(() =>
      loadClinicalTestEnv(envFile("remote.env", "DATABASE_URL=postgresql://u:p@10.0.0.5:5433/veterinaria_test\n"), env),
    ).toThrow(/host "10\.0\.0\.5"/);
    expect(env).toEqual({ DATABASE_URL: DEV_URL, PGHOST: "x" });
  });

  it("rejects a file that sets PG* variables", () => {
    expect(() => readClinicalTestEnv(envFile("pg.env", `DATABASE_URL=${TEST_URL}\nPGHOST=10.0.0.5\n`))).toThrow(
      /must not set PGHOST/,
    );
  });

  it("fails instead of falling back to an inherited DATABASE_URL", () => {
    const env: Record<string, string | undefined> = { DATABASE_URL: TEST_URL };
    expect(() => loadClinicalTestEnv(envFile("empty.env", "OTHER=1\n"), env)).toThrow(/doesn't define DATABASE_URL/);
  });

  it("fails when the file is missing", () => {
    expect(() => readClinicalTestEnv(join(dir, "missing.env"))).toThrow(/need/);
  });
});
