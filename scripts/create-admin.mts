/**
 * Creates the first admin of an environment that has none (production starts
 * with roles and permissions only: the seed never creates users there, and
 * sign-up is disabled). After this, that admin creates everyone else in the app.
 *
 * Usage (from the repo root):
 *   npm run admin:create
 * Against another database, put its DATABASE_URL in a gitignored env file
 * (e.g. `.env.production.local`) and point dotenv at it:
 *   DOTENV_CONFIG_PATH=.env.production.local npm run admin:create
 *
 * - Asks for name, email and password in the terminal (the password is not
 *   echoed and never goes through argv or the shell history).
 * - Shows the target host and database, never credentials, and asks to confirm.
 * - Refuses if an active user can already manage users.
 * - Audited: the new admin is recorded as creating their own account, the only
 *   possible actor before any user exists. Nothing is written if any step fails.
 *
 * Run `npx prisma migrate deploy` and `npx prisma db seed` first: the admin
 * role must exist.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "better-auth/crypto";
import { auditEvent, runAudited } from "../src/lib/audit/audited";
import { diff } from "../src/lib/audit/diff";
import { prisma } from "../src/lib/prisma";
import { bootstrapAdminSchema } from "../src/lib/users/schemas";

const ADMIN_ROLE_KEY = "admin";

/** Readline output that can be muted while the password is typed. */
let muted = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
// An iterator rather than rl.question(): it buffers lines, so piped input works too.
const lines = rl[Symbol.asyncIterator]();

async function readLine(question: string) {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  if (done) throw new Error("Input ended before all answers were given.");
  return value;
}

async function ask(question: string) {
  return (await readLine(question)).trim();
}

async function askHidden(question: string) {
  muted = true;
  try {
    return await readLine(question);
  } finally {
    muted = false;
    process.stdout.write("\n");
  }
}

function describeTarget(url: string | undefined) {
  if (!url) return "(DATABASE_URL is not set)";
  const { hostname, port, pathname } = new URL(url);
  return `${hostname}${port ? `:${port}` : ""}${pathname}`;
}

async function main() {
  console.log(`Database: ${describeTarget(process.env.DATABASE_URL)}`);

  const role = await prisma.role.findUnique({ where: { key: ADMIN_ROLE_KEY }, select: { id: true, name: true } });
  if (!role) throw new Error(`Role "${ADMIN_ROLE_KEY}" not found. Run \`npx prisma db seed\` first.`);

  const managers = await prisma.user.count({
    where: { active: true, role: { permissions: { some: { permission: { key: "users:manage" } } } } },
  });
  if (managers > 0) {
    throw new Error("This database already has an active user who can manage users. Create new users from the app.");
  }

  const name = await ask("Name: ");
  const email = await ask("Email: ");
  const password = await askHidden("Password (min. 8 characters): ");
  if ((await askHidden("Repeat password: ")) !== password) throw new Error("The passwords don't match.");

  const parsed = bootstrapAdminSchema.safeParse({ name, email, password, roleId: role.id });
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n"));
  }
  const { password: plainPassword, ...data } = parsed.data;

  if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) {
    throw new Error(`A user with email ${data.email} already exists.`);
  }

  const confirmation = await ask(`Create ${data.email} as ${role.name} in this database? Type "yes": `);
  if (confirmation !== "yes") {
    console.log("Cancelled, nothing was written.");
    return;
  }

  const passwordHash = await hashPassword(plainPassword);
  const id = randomUUID();
  await runAudited(async (tx) => {
    const user = await tx.user.create({
      data: { id, ...data, createdById: id, updatedById: id },
      include: { role: { select: { key: true, name: true } } },
    });
    await tx.account.create({
      data: { userId: id, accountId: id, providerId: "credential", password: passwordHash },
    });
    const { role: userRole, ...record } = user;
    await auditEvent(
      tx,
      { actor: { ...record, role: userRole, permissions: [] }, ip: null, userAgent: null },
      { action: "CREATE", entityType: "User", entityId: id, changes: diff({}, record) },
    );
  });

  console.log(`Admin ${data.email} created. Sign in with it and create the other users from the app.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    rl.close();
    await prisma.$disconnect();
  });
