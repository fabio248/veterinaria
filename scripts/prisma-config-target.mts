/**
 * Pre-migration check used by scripts/prepare-isolated-test-db.mts. Not meant
 * to be run by hand.
 *
 * It is spawned with EXACTLY the environment and working directory that
 * `prisma migrate deploy` will get, loads prisma.config.ts the same way the
 * Prisma CLI does (including its `dotenv/config` import), and reports which
 * datasource that configuration resolves to. It opens no connection and starts
 * no Prisma engine.
 *
 * Output: one JSON line on stdout, `{"target":"host:port/database","unchanged":bool}`
 * (never credentials). prisma.config.ts resolves DATABASE_URL_UNPOOLED ??
 * DATABASE_URL, so `unchanged` is true only if both variables named the same
 * URL, the config resolves to exactly it, and loading the config modified
 * neither of them (e.g. a dotenv override). Exit code 0 only in that case.
 */
import { describeDatabaseTarget } from "../src/test/clinical-db-env";
import { configTargetUnchanged } from "../src/test/test-db-profile";

const given = process.env.DATABASE_URL;
const givenUnpooled = process.env.DATABASE_URL_UNPOOLED;
// Imported only after both are captured: the config's dotenv import runs at this point.
const { default: prismaConfig } = await import("../prisma.config");
const resolved: string | undefined = prismaConfig.datasource?.url;
const unchanged = configTargetUnchanged({
  given,
  givenUnpooled,
  resolved,
  afterDatabaseUrl: process.env.DATABASE_URL,
  afterUnpooled: process.env.DATABASE_URL_UNPOOLED,
});

process.stdout.write(`${JSON.stringify({ target: describeDatabaseTarget(resolved), unchanged })}\n`);
process.exit(unchanged ? 0 : 1);
