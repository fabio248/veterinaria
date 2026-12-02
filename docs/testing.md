# Testing: suites and PostgreSQL targets

| Command | Suite | Database |
|---|---|---|
| `npm test` | Unit (`*.test.ts`) | None (an unreachable placeholder URL) |
| `npm run test:ui` | Components (`*.ui.test.tsx`, jsdom) | None |
| `npm run test:db` | Audit log (`*.db.test.ts`) | **legacy**: exactly `127.0.0.1:5433/veterinaria_test` |
| `npm run test:clinical-db` | Clinical (`*.clinical-db.ts`) | **legacy**: exactly `127.0.0.1:5433/veterinaria_test` |
| `npm run test:db:isolated` | Audit log | **isolated**: a disposable PostgreSQL prepared for this run |
| `npm run test:clinical-db:isolated` | Clinical | **isolated** |
| `npm run test:e2e` | End to end (`e2e/*.spec.ts`, Playwright) | `DATABASE_URL` from `.env`, with the demo seed |

## End to end (Playwright)

`npm run test:e2e` builds the app and serves the production build on port 3100 (`next build && next start`), so pages don't compile on first visit and timings stay stable. The first run takes a few minutes longer because of the build; rebuild (just rerun) after changing app code.

- **Dev-server mode:** `E2E_DEV=1 npm run test:e2e` uses `next dev` instead: quicker to start while writing a spec, but slower and less stable for a full run.
- **Database:** the app and the specs use `DATABASE_URL`. Point it at a database used only for e2e, migrated and seeded (`npx prisma migrate deploy && npx prisma db seed`); the specs create patients, visits and form versions in it.
- **Existing server:** if something already listens on port 3100, Playwright reuses it as is (whatever mode it runs in). Stop it to get a fresh build.
- **Remote browser:** `PW_TEST_CONNECT_WS_ENDPOINT=ws://…` runs the browsers of a Playwright run-server elsewhere (e.g. Windows, from WSL).

Nothing else depends on the e2e server mode: CI doesn't run Playwright, and Vercel previews only build.

PostgreSQL tests write only inside transactions that are rolled back at the end of each test. Two mechanisms do this:

- **Rollback router** (`src/test/prisma-test-transaction.ts`): `src/lib/audit/*.db.test.ts`, `consultation.service.clinical-db.ts` and `consultation.service.writes.clinical-db.ts`. Writes attempted outside `withRollback()` are refused.
- **Real client + forced rollback**: `src/modules/consultations/consultation.clinical-db.ts` still uses the real Prisma client with `runAudited` and throws a `Rollback` error at the end of each test. Nothing refuses a write made outside those helpers, so a faulty test there could commit. Moving it to the router is pending (H-1).

## Profiles

The contract lives in `src/test/test-db-profile.ts` (pure validators) and `src/test/test-db-identity.ts` (I/O). **Deny by default:** an unknown `TEST_DB_PROFILE` is an error, and there is no variable or mode to skip a check.

### legacy (unchanged target)

The legacy configurations, their setup files and `src/test/clinical-db-env.ts` are unchanged. Only the per-file header changed: it now calls `src/test/test-db-guard.ts`, which applies the same exact-target rule when `TEST_DB_PROFILE` is unset.

- Reads only `.env.test` (`DATABASE_URL`). The target must be exactly `127.0.0.1:5433/veterinaria_test`. This is checked when the config loads, in `src/test/clinical-db.setup.ts`, and in each test file before Prisma is loaded.
- The legacy configurations don't read `TEST_DB_PROFILE`. If it is set to anything but `legacy` (exported, or in `.env.test`), each test file's guard aborts before Prisma is loaded. An unknown value is an error, and `isolated` without the isolated setup's authorization is refused.
- `npm run test:db` also verifies the server in its setup (`src/test/db-identity.setup.ts`: explicit credentials, JavaScript `pg` client, read-only session, `current_database()`).
- `npm run test:clinical-db` doesn't. Its only setup file is `src/test/clinical-db.setup.ts`, and each test file checks the server itself (`current_database()` after its first query). A setup-level identity check for this suite is still pending (F5).
- The legacy suites have no run lock, marker or `system_identifier` check. They rely on the exact target, serial execution and rollback.

### isolated (disposable)

1. Prepare a run (Docker and a local `postgres:17-alpine` image required; nothing is downloaded):

   ```bash
   npm run test-db:prepare-isolated -- --port 5441
   ```

   It creates a new container `veterinaria-itest-<token>` (own network, `127.0.0.1` only, tmpfs, no restart policy, run-id labels), applies the migrations, creates the marker table `_itest_identity`, and writes:

   - `.test-db/isolated.env`: `DATABASE_URL` (generated credentials) and `TEST_DB_PROFILE=isolated`. **Git-ignored; never commit it.**
   - `.test-db/manifest.json`: run id, container id and image, `system_identifier`, target. No secrets.

   It refuses ports 5433–5436, names `mydb`/`veterinaria_test`/`veterinaria_e2e`/`veterinaria_e2e_security`, non-loopback hosts, an existing `.test-db/` run, and an existing container name. It never stops, removes or reuses existing resources.

2. Run `npm run test:db:isolated` / `npm run test:clinical-db:isolated`.

**Checks, in order** (any failure aborts before a test file is imported):

explicit profile → pure configuration → allowed destination → manifest (and it names exactly that destination) → container provenance (`docker inspect`: id, image, labels, single `127.0.0.1:<port>` binding, tmpfs, no mounts, no restart) → first read-only connection → `current_database()` and `system_identifier` = manifest → marker = manifest (run id, disposable, container id, database) → run lock.

**Why the URL alone can't pass:** the expected `system_identifier` was read by the prepare script through `docker exec` on the container's local socket, not through the URL. The run id lives in Docker labels and in a marker the tests never create. Protected databases have neither, so pointing `DATABASE_URL` at them always fails.

**Run lock:** Vitest's global setup takes `pg_try_advisory_lock` on a dedicated session kept open for the whole run, named `veterinaria-itest-lock:<run id>`. A second simultaneous run is refused. Each worker requires that exactly this session holds the lock. The lock is released at teardown, or by PostgreSQL if the process dies; a lock session that fails during the run makes the teardown fail.

**Cleanup:** the prepared container, its network and `.test-db/` stay until you remove them deliberately. Prepare a new run for each validation. Remove only what this run created, and stop at the first discrepancy (unknown id, wrong label, other containers on the network) instead of improvising:

1. Read the run id and container id from `.test-db/manifest.json` (no secrets). Don't print `.test-db/isolated.env`: it holds the generated credentials.
2. Verify the container against the manifest without dumping its environment, e.g. `docker inspect --type container veterinaria-itest-<token> --format '{{.Id}} {{index .Config.Labels "veterinaria.itest.run_id"}} {{len .Mounts}}'`: same full id, same run id label, no mounts.
3. `docker stop <container id>`, then `docker rm <container id>` (never `-f`).
4. Verify the network: `docker network inspect veterinaria-itest-<token>-net` must carry the same run id label and have no containers connected. Then `docker network rm veterinaria-itest-<token>-net`.
5. Handle `.test-db/isolated.env` and `.test-db/manifest.json` deliberately: archive them to a private location (compare size and SHA-256 before removing the originals) or delete them. `.test-db/` must be empty before the next run.

### Environment rules

- The isolated suites read only `.test-db/isolated.env`. An inherited `DATABASE_URL` or `TEST_DB_PROFILE` that differs from it aborts the run (don't export the development URL in the same shell).
- In the isolated suites, every `PG*` variable is removed in each worker and `NODE_PG_FORCE_NATIVE` is refused.
- The Prisma CLI loads `prisma.config.ts`, which resolves its datasource as `DATABASE_URL_UNPOOLED ?? DATABASE_URL` and imports `dotenv/config` (reads `.env`). Two ways a `.env` could redirect `migrate deploy`: a file defining only `DATABASE_URL_UNPOOLED` wins over an explicit `DATABASE_URL`, and `DOTENV_CONFIG_OVERRIDE` / `DOTENV_CONFIG_PATH` (or `dotenv_config_*` arguments) make a `.env` / `.env.test` file **replace** already-set variables. `prisma.config.ts` itself is unchanged; the prepare script handles both:
  - refuses to start if the shell sets `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `TEST_DB_PROFILE`, `NODE_PG_FORCE_NATIVE` or any `DOTENV_CONFIG_*`, in any letter case (Windows variable names are case-insensitive), even when the value is empty;
  - runs `prisma migrate deploy` directly with `node` (no npx, no shell), fixed arguments and an environment built from an allowlist of operating-system variables plus **both** `DATABASE_URL` and `DATABASE_URL_UNPOOLED` set to the same isolated URL (any other spelling of those two names is dropped). Since dotenv never overrides a set variable without `DOTENV_CONFIG_OVERRIDE`, a `.env` can't introduce another target;
  - checks first, with that same environment and working directory, the target Prisma will actually use (`scripts/prisma-config-target.mts`: loads `prisma.config.ts` the way the CLI does, no connection, no engine). It passes only if both variables named the same non-empty isolated URL before loading, `prisma.config.ts` resolves to exactly that URL, and loading it (including its dotenv import) changed neither variable. It runs before touching Docker and again right before `migrate deploy`; any other result stops the script with "Prisma configuration pre-flight … refused" and nothing is migrated (it prints `host:port/database` only, never credentials);
  - after migrating, counts the applied migrations inside the container (`docker exec`) and stops if the count differs from `prisma/migrations`.
- Never migrate a test database by hand with the development `.env`.
- **Windows file permissions (known MVP risk, not enforced).** The prepare script writes the generated credentials with `mode: 0o600` to `.test-db/isolated.env` and to the temporary `.test-db/<token>.container.env` (handed to `docker run --env-file`, then removed on every exit path). On Windows that mode does **not** produce a restricted ACL: each file inherits the permissions of its folder. Before preparing a run, check that the effective ACL of the working copy (and so of `.test-db/`) only grants read access to the accounts that should see these credentials (`icacls .test-db` shows them). Keep `isolated.env` in place only while the run is in use, never copy it to shared or synced folders, and archive or delete it deliberately during cleanup (see **Cleanup**). If the temporary `.container.env` file is ever left behind (the script says so), delete it by hand. Nothing checks these ACLs automatically.
