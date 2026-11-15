/**
 * Setup of the UI component tests (vitest.ui.config.mts): jsdom matchers,
 * cleanup between tests, and a hard stop if a real database could be reached.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const UNREACHABLE_DATABASE = "@127.0.0.1:1/no_database_for_ui_tests";

if (!process.env.DATABASE_URL?.endsWith(UNREACHABLE_DATABASE)) {
  throw new Error("UI tests must run with the placeholder DATABASE_URL from vitest.ui.config.mts. Aborting.");
}
for (const key of ["PGHOST", "PGHOSTADDR", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSERVICE", "PGSERVICEFILE"]) {
  delete process.env[key];
}

// Vitest doesn't expose globals here, so React Testing Library can't register its own cleanup.
afterEach(() => cleanup());
