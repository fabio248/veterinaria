/** Reads existing rows from DATABASE_URL; writes nothing. */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { prisma } = await import("@/lib/prisma");
const { listAuditLog } = await import("./queries");

afterAll(() => prisma.$disconnect());

const total = await prisma.auditLog.count();

describe.skipIf(total < 4)("listAuditLog pagination (database)", () => {
  it("walks every row exactly once, newest first", async () => {
    const all = await prisma.auditLog.findMany({
      select: { id: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listAuditLog({ cursor }, 3);
      expect(page.entries.length).toBeLessThanOrEqual(3);
      seen.push(...page.entries.map((entry) => entry.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toEqual(all.map((row) => row.id));
  });

  it("returns no next cursor on the last page", async () => {
    const page = await listAuditLog({}, total);
    expect(page.entries).toHaveLength(total);
    expect(page.nextCursor).toBeNull();
  });
});
