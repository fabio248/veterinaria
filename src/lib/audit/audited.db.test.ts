/**
 * Integration tests against the database in DATABASE_URL (local Postgres).
 * They leave no data behind: every write is rolled back, and the
 * append-only checks run inside transactions that abort.
 * Requires a migrated and seeded database (`npx prisma db seed`).
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => {
    throw new Error("outside a request");
  },
}));

const { prisma } = await import("@/lib/prisma");
const { auditedCreate, auditedUpdate, runAudited } = await import("./audited");

class Rollback extends Error {}

const dbUser = await prisma.user.findFirst({ include: { role: true } });

const actor: SessionUser | null = dbUser && {
  id: dbUser.id,
  name: dbUser.name,
  email: dbUser.email,
  active: dbUser.active,
  role: { key: dbUser.role.key, name: dbUser.role.name },
  permissions: [],
};

afterAll(() => prisma.$disconnect());

describe.skipIf(!actor)("audited writes (database)", () => {
  const ctx = { actor: actor! };

  it("writes the change and its audit row together", async () => {
    await expect(
      runAudited(async (tx) => {
        await auditedUpdate(tx, ctx, "User", actor!.id, { name: `${actor!.name} (test)` });
        const rows = await tx.auditLog.findMany({ where: { entityType: "User", entityId: actor!.id, action: "UPDATE" } });
        const last = rows.at(-1);
        expect(last?.changes).toEqual({ name: { from: actor!.name, to: `${actor!.name} (test)` } });
        expect(last?.actorId).toBe(actor!.id);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it("leaves no audit row and no change when the transaction fails", async () => {
    const auditCountBefore = await prisma.auditLog.count();

    await expect(
      runAudited(async (tx) => {
        await auditedUpdate(tx, ctx, "User", actor!.id, { name: "Should not persist" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await prisma.auditLog.count()).toBe(auditCountBefore);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: actor!.id } });
    expect(user.name).toBe(actor!.name);
  });

  it("leaves no audit row when the write itself fails", async () => {
    const auditCountBefore = await prisma.auditLog.count();

    await expect(
      runAudited((tx) =>
        // Duplicate email violates the unique constraint.
        auditedCreate(tx, ctx, "User", { name: "Dup", email: actor!.email, roleId: dbUser!.roleId }),
      ),
    ).rejects.toThrow();

    expect(await prisma.auditLog.count()).toBe(auditCountBefore);
  });

  it("skips the audit row when nothing changed", async () => {
    await expect(
      runAudited(async (tx) => {
        const before = await tx.auditLog.count();
        await auditedUpdate(tx, ctx, "User", actor!.id, { name: actor!.name });
        expect(await tx.auditLog.count()).toBe(before);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});

describe("audit_logs is append-only (database)", () => {
  /** Inserts a row and runs `mutate` on it in a transaction that always rolls back. */
  async function mutateFreshRow(mutate: (tx: Pick<typeof prisma, "$executeRaw">, id: string) => Promise<unknown>) {
    return prisma
      .$transaction(async (tx) => {
        const row = await tx.auditLog.create({ data: { action: "UPDATE", entityType: "Test", entityId: "1" } });
        await mutate(tx, row.id);
        throw new Rollback();
      })
      .catch((error: unknown) => error);
  }

  it("rejects UPDATE", async () => {
    const error = await mutateFreshRow((tx, id) =>
      tx.$executeRaw`UPDATE "audit_logs" SET "entityId" = '2' WHERE id = ${id}`,
    );
    expect(String(error)).toMatch(/append-only/);
  });

  it("rejects DELETE at the database level", async () => {
    const error = await mutateFreshRow((tx, id) => tx.$executeRaw`DELETE FROM "audit_logs" WHERE id = ${id}`);
    expect(String(error)).toMatch(/append-only/);
  });

  it("rejects delete through the Prisma client", async () => {
    await expect(prisma.auditLog.deleteMany({ where: { entityType: "Test" } })).rejects.toThrow(/never hard-deleted/);
    await expect(prisma.user.delete({ where: { id: "missing" } })).rejects.toThrow(/never hard-deleted/);
  });
});
