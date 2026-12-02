/**
 * Prepares a DISPOSABLE PostgreSQL for the isolated integration suites
 * (`npm run test:db:isolated`, `npm run test:clinical-db:isolated`).
 *
 *   npm run test-db:prepare-isolated -- --port 5441 [--image postgres:17-alpine]
 *
 * What it does, stopping at the first inconsistency (it never stops, removes
 * or reuses existing containers, networks, volumes or databases):
 *   0. Refuses to start if the shell carries configuration that could redirect
 *      a connection or the Prisma CLI (DATABASE_URL, DATABASE_URL_UNPOOLED,
 *      TEST_DB_PROFILE, DOTENV_CONFIG_*, NODE_PG_FORCE_NATIVE; any letter case).
 *   1. Rejects the destination before any connection: loopback, port in the
 *      reserved range (never 5433-5436), a fresh `veterinaria_itest_<token>`
 *      database, and no previous .test-db/ run files. Pre-flight of the Prisma
 *      configuration (see "Migration target" below), before Docker is touched.
 *   2. Creates a NEW container `veterinaria-itest-<token>` from a LOCAL image
 *      (--pull never) on its own network, published only on 127.0.0.1:<port>,
 *      data on tmpfs, no restart policy, labelled with the run id.
 *   3. Waits until the server accepts TCP connections (inside the container on
 *      127.0.0.1, which the image's temporary init server never listens on,
 *      and on the published host port), then reads the expected identity
 *      through Docker, independently of DATABASE_URL: `docker inspect` (id,
 *      image, labels, binding) and `docker exec … psql` on the container's
 *      local socket (system_identifier, server version).
 *   4. Connects over TCP with the URL the tests will use (read-only) and
 *      requires the same system_identifier and database: proof that the URL
 *      reaches this container and nothing else. The database must be empty.
 *   5. Applies the repository's migrations and checks their count through
 *      `docker exec` (see "Migration target").
 *   6. Creates the marker table `_itest_identity` (run id, disposable, container id, database).
 *   7. Writes .test-db/isolated.env (DATABASE_URL with the generated
 *      credentials, git-ignored) and .test-db/manifest.json (no secrets).
 *   8. Runs the same verification as the suites' global setup and prints the
 *      commands to run them. It doesn't run the suites itself.
 *
 * Migration target. prisma.config.ts imports `dotenv/config`, which honors
 * DOTENV_CONFIG_PATH / DOTENV_CONFIG_OVERRIDE (and `dotenv_config_*` CLI
 * arguments): with an override, a `.env` / `.env.test` file would REPLACE an
 * explicit DATABASE_URL and `migrate deploy` would hit that database. And
 * prisma.config.ts resolves DATABASE_URL_UNPOOLED ?? DATABASE_URL, so a `.env`
 * defining only DATABASE_URL_UNPOOLED would redirect it even without an override. So:
 *   - the Prisma CLI runs with a child environment built from an ALLOWLIST of
 *     operating-system variables plus DATABASE_URL and DATABASE_URL_UNPOOLED,
 *     BOTH set to the isolated URL (dotenv never overrides a set variable; no
 *     DOTENV_*, NODE_OPTIONS, npm_*, PRISMA_*, PG*…), started directly with `node
 *     node_modules/prisma/build/index.js` (no npx, no shell) and fixed
 *     arguments;
 *   - before migrating (once before Docker is touched and again right before
 *     `migrate deploy`), scripts/prisma-config-target.mts loads prisma.config.ts
 *     with that SAME environment and working directory and must report that both
 *     variables named the isolated URL, the resolved datasource is exactly it,
 *     and loading the config changed neither of them. No connection.
 *   - after migrating, the applied migrations are counted inside the container
 *     through `docker exec`.
 *
 * Secrets. The password is generated here, written only to .test-db/isolated.env
 * and passed to Docker through a temporary env file that is removed in every
 * path (normal, error, process.exit, Ctrl+C), never on a command line or in the
 * manifest. Every message this script prints is passed through `redact`.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { join } from "node:path";
import { parse } from "dotenv";
import { describeDatabaseTarget } from "../src/test/clinical-db-env";
import { dropPgVariables, type GuardDeps, realGuardDeps, toContainerFacts, verifyIsolatedDatabase } from "../src/test/test-db-identity";
import {
  assertContainerProvenance,
  assertIsolatedTarget,
  inheritedRedirectVariables,
  ISOLATED_CONTAINER_PREFIX,
  ISOLATED_DATABASE_PREFIX,
  ISOLATED_ENV_FILE,
  ISOLATED_HOST,
  LABEL_DATABASE,
  LABEL_PURPOSE,
  LABEL_PURPOSE_VALUE,
  LABEL_RUN_ID,
  MANIFEST_FILE,
  MANIFEST_VERSION,
  MARKER_TABLE,
  parseRunManifest,
  PREPARE_TOOL,
  type RunManifest,
  TEST_DB_DIR,
  withMigrationTarget,
} from "../src/test/test-db-profile";

const ROOT = process.cwd();
const DATA_DIR = "/var/lib/postgresql/data";
const PRISMA_CLI = join(ROOT, "node_modules", "prisma", "build", "index.js");
const TSX_CLI = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const CONFIG_CHECK_SCRIPT = join(ROOT, "scripts", "prisma-config-target.mts");
const READY_TIMEOUT_MS = 60_000;
const READY_INTERVAL_MS = 500;

/** Operating-system variables the Prisma CLI / tsx may need. Everything else is dropped. */
const CHILD_ENV_ALLOWLIST = new Set([
  "PATH",
  "PATHEXT",
  "SYSTEMROOT",
  "SYSTEMDRIVE",
  "WINDIR",
  "COMSPEC",
  "TEMP",
  "TMP",
  "TMPDIR",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMDATA",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
  "OS",
  "LANG",
]);

// ---------------------------------------------------------------------------
// Secrets: redaction and guaranteed removal of temporary files
// ---------------------------------------------------------------------------

const secrets: string[] = [];
const secretFiles = new Set<string>();

/** Removes every value registered as secret from a message. */
function redact(text: string): string {
  let result = text;
  for (const secret of secrets) if (secret !== "") result = result.split(secret).join("***");
  return result;
}

function removeSecretFiles(): void {
  for (const file of [...secretFiles]) {
    try {
      rmSync(file, { force: true });
      secretFiles.delete(file);
    } catch {
      console.error(redact(`prepare-isolated-test-db: couldn't remove the temporary credentials file ${file}; delete it by hand.`));
    }
  }
}

// process.exit() skips `finally` blocks but runs synchronous "exit" listeners.
process.on("exit", removeSecretFiles);
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as NodeJS.Signals[]) {
  process.once(signal, () => {
    removeSecretFiles();
    process.exit(130);
  });
}

/** Prints a redacted message and exits with 1 (temporary secret files are removed by the exit listener). */
function stop(message: string): never {
  removeSecretFiles();
  console.error(redact(`prepare-isolated-test-db: ${message}`));
  process.exit(1);
}

/** First line of an error message, redacted. */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return redact(message.split(/\r?\n/)[0] ?? "unknown error");
}

/** Runs one preparation step; any exception becomes a controlled stop. */
function step<T>(what: string, fn: () => T, leftBehind: string): T {
  try {
    return fn();
  } catch (error) {
    stop(`${what} failed (${describeError(error)}). ${leftBehind}`);
  }
}

async function stepAsync<T>(what: string, fn: () => Promise<T>, leftBehind: string): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    stop(`${what} failed (${describeError(error)}). ${leftBehind}`);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function docker(args: string[], options: { input?: string } = {}): string {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 60_000, windowsHide: true, input: options.input, stdio: ["pipe", "pipe", "pipe"] }).trim();
}

/** psql inside the container, over its local socket (independent of DATABASE_URL). */
function psqlInContainer(containerId: string, user: string, database: string, sql: string): string {
  return docker(["exec", "-i", containerId, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", database, "-tA"], { input: sql });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, ISOLATED_HOST, () => server.close(() => resolve(true)));
  });
}

/** True if a TCP connection to host:port opens (no protocol exchange, closed immediately). */
function tcpOpens(host: string, port: number, timeoutMs = 2_000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

function containerRunning(containerId: string): boolean {
  try {
    return docker(["inspect", "--type", "container", "--format", "{{.State.Running}}", containerId]) === "true";
  } catch {
    return false;
  }
}

/**
 * Environment for the Prisma CLI and the pre-flight: OS allowlist + the isolated
 * URL as BOTH DATABASE_URL and DATABASE_URL_UNPOOLED (prisma.config.ts resolves
 * UNPOOLED ?? DATABASE_URL), so a .env can't introduce another target.
 */
function prismaChildEnv(databaseUrl: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && CHILD_ENV_ALLOWLIST.has(key.toUpperCase())) env[key] = value;
  }
  env.CHECKPOINT_DISABLE = "1";
  env.PRISMA_HIDE_UPDATE_MESSAGE = "1";
  return withMigrationTarget(env, databaseUrl);
}

/**
 * Type-only bridge for spawnSync's `env`. Next augments NodeJS.ProcessEnv with a
 * required `readonly NODE_ENV` (node_modules/next/types/global.d.ts), which
 * describes THIS process, not a child environment built here. Node accepts any
 * string map as `env` at runtime, and the child gets exactly `env`'s entries
 * (no NODE_ENV is added). The value is returned unchanged; only its static type
 * changes. Values stay `string` (never undefined) because the argument type requires it.
 */
function asChildProcessEnv(env: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return env as NodeJS.ProcessEnv;
}

/**
 * Loads prisma.config.ts in a child with the given environment (the one
 * `migrate deploy` will get) and requires that it resolves to exactly
 * `databaseUrl`, with DATABASE_URL and DATABASE_URL_UNPOOLED unchanged. No connection.
 */
function assertPrismaConfigTarget(databaseUrl: string, env: Record<string, string>, when: string): void {
  const result = spawnSync(process.execPath, [TSX_CLI, CONFIG_CHECK_SCRIPT], {
    cwd: ROOT,
    env: asChildProcessEnv(env),
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lastLine = (result.stdout ?? "").trim().split(/\r?\n/).pop() ?? "";
  let report: { target?: unknown; unchanged?: unknown } = {};
  try {
    report = JSON.parse(lastLine) as typeof report;
  } catch {
    // handled below
  }
  const expected = describeDatabaseTarget(databaseUrl);
  if (result.status !== 0 || report.unchanged !== true || report.target !== expected) {
    stop(
      `Prisma configuration pre-flight (${when}) refused: prisma.config.ts resolves to ${typeof report.target === "string" ? report.target : "an unknown target"}` +
        ` instead of ${expected} (exit ${String(result.status)}). Check .env files and DOTENV_* settings. Nothing was migrated.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  // 0. Shell configuration that could redirect a connection or the Prisma CLI
  const contradicting = inheritedRedirectVariables(process.env);
  if (contradicting.length > 0) stop(`unset ${contradicting.join(", ")} in this shell first; the isolated run must not inherit them.`);

  // 1. Destination, before any connection
  if (!existsSync(join(ROOT, "package.json")) || !existsSync(join(ROOT, "prisma", "migrations"))) stop("run it from the repository root.");
  for (const tool of [PRISMA_CLI, TSX_CLI, CONFIG_CHECK_SCRIPT]) if (!existsSync(tool)) stop(`missing ${tool}; run npm ci first.`);
  if (existsSync(join(ROOT, ISOLATED_ENV_FILE)) || existsSync(join(ROOT, MANIFEST_FILE))) {
    stop(`${TEST_DB_DIR}/ already holds a run; this script never reuses or overwrites one. Move it away deliberately first.`);
  }
  const port = Number(argument("port"));
  const image = argument("image") ?? "postgres:17-alpine";
  if (!Number.isInteger(port)) stop("--port <n> is required.");

  const token = randomBytes(6).toString("hex");
  const runId = randomUUID();
  const database = `${ISOLATED_DATABASE_PREFIX}${token}`;
  const containerName = `${ISOLATED_CONTAINER_PREFIX}${token}`;
  const networkName = `${containerName}-net`;
  const user = `itest_${token}`;
  const password = randomBytes(24).toString("base64url");
  secrets.push(password, encodeURIComponent(password));
  const databaseUrl = `postgresql://${user}:${password}@${ISOLATED_HOST}:${port}/${database}?schema=public`;

  step("destination check", () => assertIsolatedTarget(databaseUrl), "Nothing was created.");
  const migrateEnv = prismaChildEnv(databaseUrl);
  assertPrismaConfigTarget(databaseUrl, migrateEnv, "before creating anything");
  const existing = step("container name check", () => docker(["ps", "-a", "-q", "--filter", `name=^${containerName}$`]), "Nothing was created.");
  if (existing !== "") stop(`container ${containerName} already exists.`);
  if (!(await portIsFree(port))) stop(`${ISOLATED_HOST}:${port} is in use.`);
  const migrationCount = readdirSync(join(ROOT, "prisma", "migrations"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  if (migrationCount < 1) stop("no migrations in prisma/migrations.");

  // 2. New container (never an existing one)
  mkdirSync(join(ROOT, TEST_DB_DIR), { recursive: true });
  const containerEnvFile = join(ROOT, TEST_DB_DIR, `${token}.container.env`);
  secretFiles.add(containerEnvFile);
  let containerId = "";
  let createFailure: string | undefined;
  try {
    writeFileSync(containerEnvFile, `POSTGRES_USER=${user}\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_DB=${database}\n`, { encoding: "utf8", mode: 0o600 });
    docker(["network", "create", "--driver", "bridge", "--label", `${LABEL_RUN_ID}=${runId}`, networkName]);
    containerId = docker([
      "run", "-d", "--pull", "never", "--restart", "no",
      "--name", containerName, "--network", networkName,
      "--label", `${LABEL_RUN_ID}=${runId}`, "--label", `${LABEL_DATABASE}=${database}`, "--label", `${LABEL_PURPOSE}=${LABEL_PURPOSE_VALUE}`,
      "--env-file", containerEnvFile,
      "-p", `${ISOLATED_HOST}:${port}:5432`,
      "--tmpfs", `${DATA_DIR}:rw,size=512m`,
      image,
    ]);
  } catch (error) {
    createFailure = describeError(error);
  } finally {
    // Removed here on every path; the "exit" listener is only a backstop.
    removeSecretFiles();
  }
  if (createFailure !== undefined) {
    stop(`couldn't create the container (${createFailure}; is ${image} available locally?). Nothing existing was touched; inspect ${containerName}/${networkName} if they were created.`);
  }
  if (!/^[0-9a-f]{64}$/.test(containerId)) stop(`docker run didn't return a full container id. Inspect ${containerName}/${networkName}.`);
  const leftRunning = `${containerName} and ${networkName} were left for inspection; nothing else was touched.`;

  // 3a. Readiness over TCP (the entrypoint's temporary init server listens on the socket only)
  let ready = false;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (!ready && Date.now() < deadline) {
    if (!containerRunning(containerId)) stop(`${containerName} stopped while starting (see docker logs ${containerName}). ${leftRunning}`);
    const inContainer =
      spawnSync("docker", ["exec", containerId, "pg_isready", "-h", "127.0.0.1", "-p", "5432", "-U", user, "-d", database, "-q"], { windowsHide: true, stdio: "ignore" }).status === 0;
    ready = inContainer && (await tcpOpens(ISOLATED_HOST, port));
    if (!ready) await sleep(READY_INTERVAL_MS);
  }
  if (!ready) stop(`${containerName} didn't accept TCP connections on ${ISOLATED_HOST}:${port} within ${READY_TIMEOUT_MS / 1000}s. ${leftRunning}`);

  // 3b. Expected identity, through Docker only
  const facts = step("docker inspect", () => toContainerFacts(JSON.parse(docker(["inspect", "--type", "container", containerId]))), leftRunning);
  const identityLine = step(
    "reading system_identifier through docker exec",
    () => psqlInContainer(containerId, user, database, "SELECT system_identifier::text || '|' || current_setting('server_version') FROM pg_control_system();"),
    leftRunning,
  );
  const [systemIdentifier, serverVersion] = identityLine.split("|");
  if (!/^[0-9]+$/.test(systemIdentifier ?? "")) stop(`couldn't read system_identifier through docker exec. ${leftRunning}`);
  const manifest: RunManifest = step(
    "building the run manifest",
    () =>
      parseRunManifest({
        version: MANIFEST_VERSION,
        profile: "isolated",
        runId,
        createdAt: new Date().toISOString(),
        container: { id: containerId, name: containerName, imageId: facts.imageId },
        postgres: { systemIdentifier, serverVersion: (serverVersion ?? "").split(" ")[0] },
        target: { host: ISOLATED_HOST, port, database },
        provenance: { tool: PREPARE_TOOL, identitySource: "docker-exec-local-socket", migrations: migrationCount },
      }),
    leftRunning,
  );

  // 3c. Provenance BEFORE the first PostgreSQL connection and before migrating: the same check the suites run
  // (single 127.0.0.1:<port> binding, tmpfs data directory, no mounts, no restart policy, labels, image, running).
  step("container provenance", () => assertContainerProvenance(manifest, facts), leftRunning);

  // 4. The URL must reach exactly this container; the database must be empty
  dropPgVariables();
  const deps: GuardDeps = await stepAsync("loading the pg client", () => realGuardDeps(ROOT), leftRunning);
  const observed = await stepAsync(
    "TCP identity check",
    async () => {
      const probe = deps.createClient({ connectionString: databaseUrl, applicationName: `veterinaria-itest-prepare:${runId}`, readOnly: true });
      probe.on("error", () => undefined);
      try {
        await probe.connect();
        const { rows } = await probe.query<{ database: string; system_identifier: string; tables: string }>(
          `SELECT current_database() AS database,
                  (SELECT system_identifier::text FROM pg_control_system()) AS system_identifier,
                  (SELECT count(*)::text FROM information_schema.tables WHERE table_schema = 'public') AS tables`,
        );
        return rows[0];
      } finally {
        await probe.end().catch(() => undefined);
      }
    },
    `Stopped before migrating. ${leftRunning}`,
  );
  if (observed?.database !== database || observed?.system_identifier !== systemIdentifier) {
    stop(`the URL reaches a server whose identity differs from the container's (docker exec). Stopped before migrating. ${leftRunning}`);
  }
  if (observed.tables !== "0") stop(`the new database isn't empty. Stopped before migrating. ${leftRunning}`);

  // 5. Migrations: allowlisted environment, pre-flight of the effective Prisma configuration, no npx / shell
  assertPrismaConfigTarget(databaseUrl, migrateEnv, "right before migrate deploy");
  const migrate = spawnSync(process.execPath, [PRISMA_CLI, "migrate", "deploy"], {
    cwd: ROOT,
    env: asChildProcessEnv(migrateEnv),
    encoding: "utf8",
    timeout: 300_000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (migrate.stdout) process.stdout.write(redact(migrate.stdout));
  if (migrate.stderr) process.stderr.write(redact(migrate.stderr));
  if (migrate.status !== 0) stop(`prisma migrate deploy failed (exit ${String(migrate.status)}). ${leftRunning}`);
  const applied = step(
    "counting applied migrations through docker exec",
    () => psqlInContainer(containerId, user, database, "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;"),
    leftRunning,
  );
  if (applied !== String(migrationCount)) stop(`expected ${migrationCount} applied migrations, found ${applied}. ${leftRunning}`);

  // 6. Marker (created here, never by the tests)
  step(
    "creating the marker table",
    () =>
      psqlInContainer(
        containerId, user, database,
        `CREATE TABLE public.${MARKER_TABLE} (
           run_id uuid PRIMARY KEY,
           disposable boolean NOT NULL CHECK (disposable),
           container_id text NOT NULL,
           database text NOT NULL,
           created_at timestamptz NOT NULL DEFAULT now()
         );
         INSERT INTO public.${MARKER_TABLE} (run_id, disposable, container_id, database)
         VALUES ('${runId}', true, '${containerId}', '${database}');`,
      ),
    leftRunning,
  );

  // 7. Run files
  step(
    "writing the run files",
    () => {
      writeFileSync(join(ROOT, ISOLATED_ENV_FILE), `DATABASE_URL=${databaseUrl}\nTEST_DB_PROFILE=isolated\n`, { encoding: "utf8", mode: 0o600 });
      writeFileSync(join(ROOT, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    },
    `${leftRunning} Check ${TEST_DB_DIR}/ for partial run files.`,
  );

  // 8. Same verification as the suites' global setup
  await stepAsync(
    "final verification",
    async () => {
      const verifyDeps: GuardDeps = { ...deps, env: { ...process.env, DATABASE_URL: undefined, TEST_DB_PROFILE: undefined } };
      const reloaded = parse(readFileSync(join(ROOT, ISOLATED_ENV_FILE), "utf8"));
      if (reloaded.DATABASE_URL !== databaseUrl) throw new Error("isolated.env didn't round-trip");
      await verifyIsolatedDatabase(verifyDeps, { requireLock: false });
    },
    `Run files and ${containerName} were left for inspection.`,
  );

  console.log(`Prepared ${containerName} (run ${runId}) on ${ISOLATED_HOST}:${port}/${database}.`);
  console.log("Next (each requires its own authorization in this project):");
  console.log("  npm run test:db:isolated");
  console.log("  npm run test:clinical-db:isolated");
  console.log(`The container, its network and ${TEST_DB_DIR}/ are kept until removed deliberately.`);
}

await main().catch((error: unknown) => stop(`unexpected error (${describeError(error)}).`));
