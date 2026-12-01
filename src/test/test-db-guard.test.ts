/**
 * Per-file guard (src/test/test-db-guard.ts): pure, no connection.
 * A test file calls it before importing Prisma, so these cases cover
 * "connect / write before validation" for the PostgreSQL suites: the guard
 * throws first, and Prisma (hence any write) is never loaded.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  assertServerDatabase,
  assertTestDatabaseUrl,
  clearIsolatedAuthorization,
  currentIsolatedAuthorization,
  recordIsolatedAuthorization,
} from "./test-db-guard";

const LEGACY_URL = "postgresql://u:p@127.0.0.1:5433/veterinaria_test";
const DB = "veterinaria_itest_a1b2c3d4e5f6";
const ISOLATED_URL = `postgresql://u:p@127.0.0.1:5441/${DB}?schema=public`;
const AUTH = { profile: "isolated" as const, runId: "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c", database: DB, systemIdentifier: "1" };

afterEach(() => clearIsolatedAuthorization());

describe("legacy profile (unchanged behavior)", () => {
  it("accepts only the historical target, with TEST_DB_PROFILE unset or legacy", () => {
    expect(assertTestDatabaseUrl(LEGACY_URL, {})).toBe("veterinaria_test");
    expect(assertTestDatabaseUrl(LEGACY_URL, { TEST_DB_PROFILE: "legacy" })).toBe("veterinaria_test");
    expect(() => assertTestDatabaseUrl(ISOLATED_URL, {})).toThrow(/only run against 127.0.0.1:5433\/veterinaria_test/);
    expect(() => assertTestDatabaseUrl("postgresql://u:p@127.0.0.1:5433/mydb", {})).toThrow();
  });

  it("ignores an isolated authorization: legacy can't be widened", () => {
    recordIsolatedAuthorization(AUTH);
    expect(() => assertTestDatabaseUrl(ISOLATED_URL, { TEST_DB_PROFILE: "legacy" })).toThrow();
  });
});

describe("isolated profile", () => {
  it("a worker without authorization is refused, even with a valid isolated URL", () => {
    expect(currentIsolatedAuthorization()).toBeUndefined();
    expect(() => assertTestDatabaseUrl(ISOLATED_URL, { TEST_DB_PROFILE: "isolated" })).toThrow(/no verified authorization/);
  });

  it("accepts the authorized database only", () => {
    recordIsolatedAuthorization(AUTH);
    expect(assertTestDatabaseUrl(ISOLATED_URL, { TEST_DB_PROFILE: "isolated" })).toBe(DB);
    expect(() => assertTestDatabaseUrl(ISOLATED_URL.replace(DB, "veterinaria_itest_ffffffffffff"), { TEST_DB_PROFILE: "isolated" })).toThrow(/authorized database/);
    expect(() => assertTestDatabaseUrl(LEGACY_URL, { TEST_DB_PROFILE: "isolated" })).toThrow(/protected/);
  });

  it("the recorded authorization can't be mutated", () => {
    recordIsolatedAuthorization(AUTH);
    expect(Object.isFrozen(currentIsolatedAuthorization())).toBe(true);
  });
});

describe("unknown profiles and server check", () => {
  it("rejects any other TEST_DB_PROFILE (there is no way to skip the checks)", () => {
    for (const value of ["off", "skip", "", "ISOLATED"]) expect(() => assertTestDatabaseUrl(LEGACY_URL, { TEST_DB_PROFILE: value })).toThrow();
  });

  it("compares the database the server reports", () => {
    expect(() => assertServerDatabase("veterinaria_test", "veterinaria_test")).not.toThrow();
    expect(() => assertServerDatabase(DB, DB)).not.toThrow();
    expect(() => assertServerDatabase("mydb", DB)).toThrow(/expected/);
    expect(() => assertServerDatabase(undefined, DB)).toThrow(/expected/);
  });
});
