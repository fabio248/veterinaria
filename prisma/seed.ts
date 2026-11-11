/**
 * Idempotent seed: syncs the permission catalog and default roles from code
 * into the database, and (outside production) creates one dev user per role.
 *
 * Safe to re-run: everything is an upsert or `skipDuplicates` insert.
 * Run with `npx prisma db seed`.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PERMISSIONS, PERMISSION_KEYS, ROLE_DEFAULTS, ROLE_KEYS } from "../src/lib/auth/permissions";
import type { RoleKey } from "../src/lib/auth/types";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type DevUserSeed = { roleKey: RoleKey; nameVar: string; emailVar: string };

const DEV_USERS: readonly DevUserSeed[] = [
  { roleKey: "admin", nameVar: "SEED_ADMIN_NAME", emailVar: "SEED_ADMIN_EMAIL" },
  { roleKey: "medico_veterinario", nameVar: "SEED_VET_NAME", emailVar: "SEED_VET_EMAIL" },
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
 * Creates one user per role from env vars, only outside production.
 * Existing users are left untouched. Passwords are added by the auth PR,
 * since credential storage depends on the auth library.
 */
async function seedDevUsers() {
  if (process.env.NODE_ENV === "production") return;

  for (const { roleKey, nameVar, emailVar } of DEV_USERS) {
    const email = process.env[emailVar]?.trim().toLowerCase();
    if (!email) {
      console.log(`Skipping dev ${roleKey} user: ${emailVar} is not set`);
      continue;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    await prisma.user.upsert({
      where: { email },
      create: { email, name: process.env[nameVar] ?? roleKey, roleId: role.id },
      update: {},
    });
  }
}

async function main() {
  await syncPermissions();
  await syncRoles();
  await seedDevUsers();
  console.log("Seed complete");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
