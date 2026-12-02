import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { configDefaults, defineConfig } from "vitest/config";
import { loadIsolatedConfig } from "./src/test/test-db-identity";

/**
 * Audit-log integration tests (`*.db.test.ts`) against an ISOLATED, disposable
 * PostgreSQL prepared by scripts/prepare-isolated-test-db.mts
 * (`npm run test:db:isolated`). The legacy `npm run test:db` is unchanged.
 *
 * Fails closed while loading: .test-db/isolated.env must select
 * TEST_DB_PROFILE=isolated (no contradicting environment value), name an
 * allowed loopback target, and match .test-db/manifest.json. No other .env is
 * read (`envDir: false`, no dotenv/config). The global setup then checks
 * container provenance, the server identity and marker, and takes the run
 * lock; each worker repeats the checks before any test file is imported.
 */
const root = fileURLToPath(new URL(".", import.meta.url));
const { databaseUrl } = loadIsolatedConfig({
  readFile: (relativePath) => readFileSync(join(root, relativePath), "utf8"),
  parseEnv: (contents) => parse(contents),
  env: process.env,
});

export default defineConfig({
  envDir: false,
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts"],
    exclude: [...configDefaults.exclude],
    env: { DATABASE_URL: databaseUrl, TEST_DB_PROFILE: "isolated" },
    globalSetup: ["./src/test/isolated-db.global-setup.ts"],
    setupFiles: ["./src/test/isolated-db.setup.ts"],
    fileParallelism: false,
    sequence: { concurrent: false, setupFiles: "list" },
  },
});
