/**
 * Setup file of vitest.clinical.config.mts. Runs before each test file, so
 * before any test imports `@/lib/prisma`.
 */
import { fileURLToPath } from "node:url";
import { loadClinicalTestEnv } from "./clinical-db-env";

loadClinicalTestEnv(fileURLToPath(new URL("../../.env.test", import.meta.url)));
