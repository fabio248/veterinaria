/**
 * Idempotent seed: syncs the permission catalog and default roles from code
 * into the database, and (outside production, or on a Vercel preview) creates
 * one dev user per role plus demo data.
 *
 * Safe to re-run: everything is an upsert or `skipDuplicates` insert.
 * Run with `npx prisma db seed`.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { PERMISSIONS, PERMISSION_KEYS, ROLE_DEFAULTS, ROLE_KEYS } from "../src/lib/auth/permissions";
import { sessionUserSelect, type RoleKey } from "../src/lib/auth/types";
import { seedDemoData } from "./seed-demo";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

/**
 * Dev users and demo data are allowed locally and on Vercel previews (each one
 * has its own Neon branch), never in production. Vercel builds previews with
 * NODE_ENV=production, so VERCEL_ENV tells them apart.
 */
const allowDevData = process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview";

type DevUserSeed = { roleKey: RoleKey; nameVar: string; emailVar: string; passwordVar: string };

const DEV_USERS: readonly DevUserSeed[] = [
  { roleKey: "admin", nameVar: "SEED_ADMIN_NAME", emailVar: "SEED_ADMIN_EMAIL", passwordVar: "SEED_ADMIN_PASSWORD" },
  { roleKey: "medico_veterinario", nameVar: "SEED_VET_NAME", emailVar: "SEED_VET_EMAIL", passwordVar: "SEED_VET_PASSWORD" },
];

async function syncPermissions() {
  for (const key of PERMISSION_KEYS) {
    await prisma.permission.upsert({
      where: { key },
      create: { key, description: PERMISSIONS[key] },
      update: { description: PERMISSIONS[key] },
    });
  }

  // Permissions removed from the code catalog no longer mean anything.
  // Deleting them cascades to role_permissions.
  const { count } = await prisma.permission.deleteMany({
    where: { key: { notIn: PERMISSION_KEYS } },
  });
  if (count > 0) console.log(`Removed ${count} permission(s) no longer in the catalog`);
}

/**
 * Upserts each default role and grants its default permissions.
 * Grants are additive: the seed never revokes a permission from a role,
 * so changes made later through an admin UI survive re-seeding.
 */
async function syncRoles() {
  const permissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const permissionIdByKey = new Map(permissions.map((p) => [p.key, p.id]));

  for (const key of ROLE_KEYS) {
    const { name, description, permissions: defaults } = ROLE_DEFAULTS[key];
    const role = await prisma.role.upsert({
      where: { key },
      create: { key, name, description },
      update: { name, description },
    });

    await prisma.rolePermission.createMany({
      data: defaults.map((permissionKey) => ({
        roleId: role.id,
        permissionId: permissionIdByKey.get(permissionKey)!,
      })),
      skipDuplicates: true,
    });
  }
}

/**
 * Creates one user per role from env vars, only when `allowDevData`.
 * Existing users are left untouched. A password login (Better Auth
 * "credential" account) is added only if the user doesn't have one yet,
 * so re-seeding never resets a password.
 */
async function seedDevUsers() {
  if (!allowDevData) return;

  for (const { roleKey, nameVar, emailVar, passwordVar } of DEV_USERS) {
    const email = process.env[emailVar]?.trim().toLowerCase();
    if (!email) {
      console.log(`Skipping dev ${roleKey} user: ${emailVar} is not set`);
      continue;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, name: process.env[nameVar] ?? roleKey, roleId: role.id },
      update: {},
    });

    const password = process.env[passwordVar];
    if (!password) {
      console.log(`Dev ${roleKey} user has no password: ${passwordVar} is not set`);
      continue;
    }
    const hasCredential = await prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
      select: { id: true },
    });
    if (!hasCredential) {
      await prisma.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: await hashPassword(password),
        },
      });
    }
  }
}

/** Demo patients and queue data for local development, created by the dev admin. */
async function seedDemo() {
  if (!allowDevData) return;
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const admin = email ? await prisma.user.findUnique({ where: { email }, select: sessionUserSelect }) : null;
  if (!admin) {
    console.log("Skipping demo data: no dev admin user (set SEED_ADMIN_EMAIL)");
    return;
  }
  // The audit only reads the actor's id; a script has no request, so no ip / user agent.
  await seedDemoData({ actor: { ...admin, permissions: [] }, ip: null, userAgent: null });
}

async function main() {
  await syncPermissions();
  await syncRoles();
  await seedDevUsers();
  await seedDemo();
  console.log("Seed complete");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
