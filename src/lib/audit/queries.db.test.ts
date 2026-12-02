/**
 * Integration tests of the bitácora queries against PostgreSQL.
 *
 * Run ONLY with `npm run test:db` (vitest.db.config.mts: guarded to
 * 127.0.0.1:5433/veterinaria_test, whose identity its setup files verify
 * before this file is imported).
 *
 * Self-contained and isolated (see src/test/prisma-test-transaction.ts):
 * `@/lib/prisma` is routed through one transaction per test that always rolls
 * back. Each test inserts its own synthetic audit rows there, with explicit
 * createdAt values (inserts in one transaction would otherwise share
 * CURRENT_TIMESTAMP) and fixed ids, and reads them through listAuditLog
 * filtered to their own entityType, so existing rows never affect the result.
 * No query runs when this file is imported.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";

// No connection: re-checks the target before Prisma is loaded.
assertTestDatabaseUrl(process.env.DATABASE_URL);

vi.mock("server-only", () => ({}));

const routing = vi.hoisted(() => ({ router: null as unknown }));
vi.mock("@/lib/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prisma")>();
  const { createTransactionRouter } = await import("@/test/prisma-test-transaction");
  const router = createTransactionRouter(actual.prisma);
  routing.router = router;
  return { prisma: router.client };
});

const { prisma } = await import("@/lib/prisma");
const { listAuditLog } = await import("./queries");
const { AUDIT_SORT_KEYS, auditOrderBy } = await import("./sort");

type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
type Tx = TransactionOf<typeof prisma>;

afterAll(() => prisma.$disconnect());

/** Only the rows of these tests carry this entityType. */
const ENTITY_TYPE = "ItestAuditPagination";

/**
 * Five rows; three share a timestamp, and with a page size of 3 that tie spans
 * the page boundary, so the id tie-breaker and the cursor are both exercised.
 * Ids differ only in their last digit, so their order doesn't depend on collation.
 */
const ROWS = [
  { id: "itest-audit-page-01", createdAt: new Date("2026-01-01T10:00:00.000Z") },
  { id: "itest-audit-page-02", createdAt: new Date("2026-01-01T11:00:00.000Z") },
  { id: "itest-audit-page-03", createdAt: new Date("2026-01-01T11:00:00.000Z") },
  { id: "itest-audit-page-04", createdAt: new Date("2026-01-01T11:00:00.000Z") },
  { id: "itest-audit-page-05", createdAt: new Date("2026-01-01T12:00:00.000Z") },
] as const;

/** Newest first, ties broken by id descending: the order listAuditLog must return. */
const EXPECTED_ORDER = ["itest-audit-page-05", "itest-audit-page-04", "itest-audit-page-03", "itest-audit-page-02", "itest-audit-page-01"];

/** Inserts the synthetic rows on `tx` (no actor: actorId is nullable). */
async function seedRows(tx: Tx): Promise<number> {
  for (const row of ROWS) {
    await tx.auditLog.create({ data: { ...row, action: "UPDATE", entityType: ENTITY_TYPE, entityId: row.id } });
  }
  return tx.auditLog.count({ where: { entityType: ENTITY_TYPE } });
}

/** Runs `fn` with the rows seeded in a transaction that always rolls back, then proves they didn't persist. */
async function withRows(fn: (tx: Tx, total: number) => Promise<void>): Promise<void> {
  await router.withRollback(async (tx) => fn(tx, await seedRows(tx)));
  // Outside the transaction (reads only): the synthetic rows are gone.
  expect(await prisma.auditLog.count({ where: { entityType: ENTITY_TYPE } })).toBe(0);
}

describe("listAuditLog pagination (database)", () => {
  it("walks every row exactly once, newest first", async () => {
    await withRows(async (tx, total) => {
      expect(total).toBe(ROWS.length);
      const all = await tx.auditLog.findMany({
        where: { entityType: ENTITY_TYPE },
        select: { id: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      expect(all.map((row) => row.id)).toEqual(EXPECTED_ORDER);

      const pages: string[][] = [];
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await listAuditLog({ entityType: ENTITY_TYPE, cursor }, { pageSize: 3 });
        expect(page.entries.length).toBeLessThanOrEqual(3);
        pages.push(page.entries.map((entry) => entry.id));
        seen.push(...page.entries.map((entry) => entry.id));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);

      expect(seen).toEqual(all.map((row) => row.id));
      // Exact pages: the shared timestamp is split across them without skipping or repeating a row.
      expect(pages).toEqual([EXPECTED_ORDER.slice(0, 3), EXPECTED_ORDER.slice(3)]);
    });
  });

  it("returns no next cursor on the last page", async () => {
    await withRows(async (_tx, total) => {
      expect(total).toBe(ROWS.length);
      const page = await listAuditLog({ entityType: ENTITY_TYPE }, { pageSize: total });
      expect(page.entries).toHaveLength(total);
      expect(page.entries.map((entry) => entry.id)).toEqual(EXPECTED_ORDER);
      expect(page.nextCursor).toBeNull();
    });
  });
});

/** Walks every page of a sort with a small page size; returns the ids in the order read. */
async function walk(sort: import("./sort").AuditSort, pageSize: number): Promise<string[]> {
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await listAuditLog({ entityType: ENTITY_TYPE, cursor }, { sort, pageSize });
    seen.push(...page.entries.map((entry) => entry.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return seen;
}

describe("listAuditLog sort (database)", () => {
  /** Same five rows, with actions and entity ids that tie across page boundaries. */
  const ACTIONS = ["UPDATE", "CREATE", "UPDATE", "CREATE", "UPDATE"] as const;

  it("walks every row exactly once for every allowlisted sort and direction", async () => {
    await router.withRollback(async (tx) => {
      for (const [index, row] of ROWS.entries()) {
        await tx.auditLog.create({
          data: { ...row, action: ACTIONS[index], entityType: ENTITY_TYPE, entityId: index < 3 ? "record-a" : "record-b" },
        });
      }
      for (const key of AUDIT_SORT_KEYS) {
        for (const direction of ["asc", "desc"] as const) {
          const sort = { key, direction };
          const expected = await tx.auditLog.findMany({
            where: { entityType: ENTITY_TYPE },
            select: { id: true },
            orderBy: auditOrderBy(sort),
          });
          expect(await walk(sort, 2), `${key} ${direction}`).toEqual(expected.map((row) => row.id));
        }
      }
    });
    expect(await prisma.auditLog.count({ where: { entityType: ENTITY_TYPE } })).toBe(0);
  });
});
