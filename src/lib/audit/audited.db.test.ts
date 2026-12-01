/**
 * Integration tests of the audited helpers against PostgreSQL.
 *
 * Run ONLY with `npm run test:db` (vitest.db.config.mts: guarded to
 * 127.0.0.1:5433/veterinaria_test, whose identity its setup files verify
 * before this file is imported) or `npm run test:db:isolated` (a disposable
 * PostgreSQL verified against its run manifest; see docs/testing.md).
 *
 * Self-contained and isolated (see src/test/prisma-test-transaction.ts):
 * - `@/lib/prisma` is routed through one transaction per test that always
 *   rolls back. runAudited() (`prisma.$transaction`) becomes a SAVEPOINT
 *   inside it, so a failing audited write rolls back to that savepoint and
 *   the test can still check the outcome on the outer transaction.
 * - Each test creates its own synthetic role and user inside that
 *   transaction: no seed, no existing users or audit rows are needed, and no
 *   query runs when this file is imported.
 * - Any write attempted outside a test transaction is refused by the router.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";
import { assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";

// No connection: re-checks the target before Prisma is loaded.
assertTestDatabaseUrl(process.env.DATABASE_URL);

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => {
    throw new Error("outside a request");
  },
}));

const routing = vi.hoisted(() => ({ router: null as unknown }));
vi.mock("@/lib/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prisma")>();
  const { createTransactionRouter } = await import("@/test/prisma-test-transaction");
  const router = createTransactionRouter(actual.prisma);
  routing.router = router;
  return { prisma: router.client };
});

const { prisma } = await import("@/lib/prisma");
const { auditedCreate, auditedUpdate, runAudited } = await import("./audited");

type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
type Tx = TransactionOf<typeof prisma>;

afterAll(() => prisma.$disconnect());

class Rollback extends Error {}

/**
 * Synthetic fixture values (they only ever exist inside a rolled-back transaction). The unique keys carry a
 * per-run tag so two runs sharing a database can't collide on the role key / user email unique indexes.
 */
const RUN_TAG = randomUUID().replace(/-/g, "").slice(0, 12);
const FIXTURE = {
  roleKey: `itest-audit-role-${RUN_TAG}`,
  roleName: "Rol de prueba (auditoría)",
  actorName: "Actor de prueba",
  actorEmail: `itest-audit-actor-${RUN_TAG}@test.invalid`,
} as const;

type Fixtures = { actor: SessionUser; roleId: string };

/** A synthetic role and user, created on `tx`. */
async function seedActor(tx: Tx): Promise<Fixtures> {
  const role = await tx.role.create({ data: { key: FIXTURE.roleKey, name: FIXTURE.roleName } });
  const user = await tx.user.create({ data: { name: FIXTURE.actorName, email: FIXTURE.actorEmail, roleId: role.id } });
  return {
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      active: user.active,
      role: { key: role.key, name: role.name },
      permissions: [],
    },
    roleId: role.id,
  };
}

/** Runs `fn` with fresh fixtures in a transaction that always rolls back, then proves they didn't persist. */
async function withActor(fn: (tx: Tx, f: Fixtures) => Promise<void>): Promise<void> {
  await router.withRollback(async (tx) => fn(tx, await seedActor(tx)));
  // Outside the transaction (reads only): the synthetic user and role are gone.
  expect(await prisma.user.count({ where: { email: FIXTURE.actorEmail } })).toBe(0);
  expect(await prisma.role.count({ where: { key: FIXTURE.roleKey } })).toBe(0);
}

describe("audited writes (database)", () => {
  it("writes the change and its audit row together", async () => {
    await withActor(async (_tx, { actor }) => {
      const ctx = { actor };
      await expect(
        runAudited(async (tx) => {
          await auditedUpdate(tx, ctx, "User", actor.id, { name: `${actor.name} (test)` });
          const rows = await tx.auditLog.findMany({ where: { entityType: "User", entityId: actor.id, action: "UPDATE" } });
          // A fresh synthetic user: this update is its only audit row.
          expect(rows).toHaveLength(1);
          const last = rows.at(-1);
          expect(last?.changes).toEqual({ name: { from: actor.name, to: `${actor.name} (test)` } });
          expect(last?.actorId).toBe(actor.id);
          // The change itself is visible in the same transaction.
          expect((await tx.user.findUniqueOrThrow({ where: { id: actor.id } })).name).toBe(`${actor.name} (test)`);
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);
    });
  });

  it("leaves no audit row and no change when the transaction fails", async () => {
    await withActor(async (tx, { actor }) => {
      const ctx = { actor };
      const auditCountBefore = await tx.auditLog.count();

      await expect(
        runAudited(async (inner) => {
          await auditedUpdate(inner, ctx, "User", actor.id, { name: "Should not persist" });
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");

      expect(await tx.auditLog.count()).toBe(auditCountBefore);
      expect(await tx.auditLog.count({ where: { entityType: "User", entityId: actor.id } })).toBe(0);
      const user = await tx.user.findUniqueOrThrow({ where: { id: actor.id } });
      expect(user.name).toBe(actor.name);
    });
  });

  it("leaves no audit row when the write itself fails", async () => {
    await withActor(async (tx, { actor, roleId }) => {
      const ctx = { actor };
      const auditCountBefore = await tx.auditLog.count();

      await expect(
        runAudited((inner) =>
          // Duplicate email violates the unique constraint.
          auditedCreate(inner, ctx, "User", { name: "Dup", email: actor.email, roleId }),
        ),
      ).rejects.toThrow();

      expect(await tx.auditLog.count()).toBe(auditCountBefore);
      expect(await tx.auditLog.count({ where: { actorId: actor.id } })).toBe(0);
      expect(await tx.user.count({ where: { email: actor.email } })).toBe(1);
    });
  });

  it("skips the audit row when nothing changed", async () => {
    await withActor(async (_tx, { actor }) => {
      const ctx = { actor };
      await expect(
        runAudited(async (tx) => {
          const before = await tx.auditLog.count();
          await auditedUpdate(tx, ctx, "User", actor.id, { name: actor.name });
          expect(await tx.auditLog.count()).toBe(before);
          expect(await tx.auditLog.count({ where: { entityType: "User", entityId: actor.id } })).toBe(0);
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);
    });
  });
});

describe("audit_logs is append-only (database)", () => {
  /**
   * Inside a test transaction, inserts a row and runs `mutate` on it in a
   * nested transaction (a savepoint) that always rolls back.
   */
  async function mutateFreshRow(mutate: (tx: Pick<Tx, "$executeRaw">, id: string) => Promise<unknown>) {
    let outcome: unknown;
    await router.withRollback(async () => {
      outcome = await prisma
        .$transaction(async (tx) => {
          const row = await tx.auditLog.create({ data: { action: "UPDATE", entityType: "Test", entityId: "1" } });
          await mutate(tx, row.id);
          throw new Rollback();
        })
        .catch((error: unknown) => error);
    });
    return outcome;
  }

  it("rejects UPDATE", async () => {
    const error = await mutateFreshRow((tx, id) =>
      tx.$executeRaw`UPDATE "audit_logs" SET "entityId" = '2' WHERE id = ${id}`,
    );
    expect(error).not.toBeInstanceOf(Rollback);
    expect(String(error)).toMatch(/append-only/);
  });

  it("rejects DELETE at the database level", async () => {
    const error = await mutateFreshRow((tx, id) => tx.$executeRaw`DELETE FROM "audit_logs" WHERE id = ${id}`);
    expect(error).not.toBeInstanceOf(Rollback);
    expect(String(error)).toMatch(/append-only/);
  });

  it("rejects delete through the Prisma client", async () => {
    // Inside a test transaction, so even a guard regression could not delete anything for real.
    await router.withRollback(async () => {
      await expect(prisma.auditLog.deleteMany({ where: { entityType: "Test" } })).rejects.toThrow(/never hard-deleted/);
      await expect(prisma.user.delete({ where: { id: "missing" } })).rejects.toThrow(/never hard-deleted/);
    });
  });
});
