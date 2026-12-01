/**
 * Unit tests of the bitácora query arguments. No database: `@/lib/prisma` is mocked, so this checks
 * what reaches Prisma (the order comes from the allowlist, the cursor from the filters). Real
 * pagination over PostgreSQL is covered by queries.db.test.ts (`npm run test:db`).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const findMany = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { auditLog: { findMany } } }));

const { listAuditLog } = await import("./queries");

const row = (id: string) => ({ id });

beforeEach(() => {
  findMany.mockReset();
});

describe("listAuditLog", () => {
  it("defaults to newest first, one extra row to detect the next page", async () => {
    findMany.mockResolvedValue([row("a"), row("b"), row("c")]);
    const page = await listAuditLog({}, { pageSize: 2 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3, where: {} }),
    );
    expect(findMany.mock.calls[0][0]).not.toHaveProperty("cursor");
    expect(page).toEqual({ entries: [row("a"), row("b")], nextCursor: "b" });
  });

  it("passes the allowlisted order and the cursor with the filters", async () => {
    findMany.mockResolvedValue([row("a")]);
    const page = await listAuditLog(
      { entityType: "User", actorId: "u1", cursor: "row-9" },
      { sort: { key: "action", direction: "asc" }, pageSize: 2 },
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { entityType: "User", actorId: "u1" },
        orderBy: [{ action: "asc" }, { createdAt: "desc" }, { id: "asc" }],
        cursor: { id: "row-9" },
        skip: 1,
      }),
    );
    expect(page.nextCursor).toBeNull();
  });
});
