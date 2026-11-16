/**
 * Safety of the default (unit) test configuration (AUD-01). Runs inside a
 * unit-test worker and checks what that worker actually received. Imports no
 * application code and opens no connection: only vitest.config.mts, which
 * imports `node:url` and `vitest/config`.
 */
import { describe, expect, it } from "vitest";

// Runtime file URL: avoids a literal `.mts` import, which tsc (bundler resolution) rejects.
const configUrl = new URL("../../vitest.config.mts", import.meta.url).href;
const { default: config, UNIT_TEST_DATABASE_URL } = await import(/* @vite-ignore */ configUrl);

describe("default test configuration: no real database (AUD-01)", () => {
  it("the worker runs with the unreachable placeholder DATABASE_URL, whatever was inherited", () => {
    expect(process.env.DATABASE_URL).toBe(UNIT_TEST_DATABASE_URL);
    const placeholder = new URL(UNIT_TEST_DATABASE_URL);
    expect(placeholder.hostname).toBe("127.0.0.1");
    expect(placeholder.port).toBe("1");
    expect(placeholder.pathname).toBe("/no_database_for_unit_tests");
  });

  it("leaves no PG* variable that could redirect a connection", () => {
    expect(Object.keys(process.env).filter((key) => /^PG/i.test(key))).toEqual([]);
  });

  it("excludes the PostgreSQL suites and keeps Vitest's default exclusions", () => {
    expect(config.test.exclude).toEqual(
      expect.arrayContaining(["**/node_modules/**", "**/.git/**", "**/*.db.test.ts", "**/*.clinical-db.ts"]),
    );
  });

  it("loads no .env file: no dotenv setup and envDir disabled", () => {
    expect(config.test.setupFiles).not.toContain("dotenv/config");
    expect(config.envDir).toBe(false);
    expect(config.test.env).toEqual({ DATABASE_URL: UNIT_TEST_DATABASE_URL });
  });
});
