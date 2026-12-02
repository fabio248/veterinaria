import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { configDefaults, defineConfig } from "vitest/config";
import { loadIsolatedConfig } from "./src/test/test-db-identity";

/**
 * Clinical integration tests (`*.clinical-db.ts`) against an ISOLATED,
 * disposable PostgreSQL (`npm run test:clinical-db:isolated`). The legacy
 * `npm run test:clinical-db` is unchanged. Same guard chain as
 * vitest.db.isolated.config.mts: load-time configuration checks, global setup
 * (provenance, identity, marker, run lock) and per-worker re-verification.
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
    include: ["src/**/*.clinical-db.ts"],
    exclude: [...configDefaults.exclude],
    env: { DATABASE_URL: databaseUrl, TEST_DB_PROFILE: "isolated" },
    globalSetup: ["./src/test/isolated-db.global-setup.ts"],
    setupFiles: ["./src/test/isolated-db.setup.ts"],
    fileParallelism: false,
    sequence: { concurrent: false, setupFiles: "list" },
  },
});
