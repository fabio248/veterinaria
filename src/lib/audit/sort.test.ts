import { describe, expect, it } from "vitest";
import { AUDIT_SORT_KEYS, auditLogHref, auditOrderBy, DEFAULT_AUDIT_SORT, parseAuditLogSort } from "./sort";

describe("parseAuditLogSort", () => {
  it("defaults to today's order (newest first)", () => {
    expect(parseAuditLogSort({})).toEqual({ key: "createdAt", direction: "desc" });
    expect(DEFAULT_AUDIT_SORT).toEqual({ key: "createdAt", direction: "desc" });
  });

  it("keeps an allowlisted key and direction", () => {
    expect(parseAuditLogSort({ sort: "action", dir: "desc" })).toEqual({ key: "action", direction: "desc" });
    expect(parseAuditLogSort({ sort: "createdAt", dir: "asc" })).toEqual({ key: "createdAt", direction: "asc" });
    expect(parseAuditLogSort({ sort: "entityType", dir: "asc" })).toEqual({ key: "entityType", direction: "asc" });
  });

  it("falls back to the default on junk, never passing raw input on", () => {
    for (const sort of ["actor", "actor.name", "id", "changes", "createdAt; DROP TABLE", "", "__proto__", "ACTION"]) {
      expect(parseAuditLogSort({ sort, dir: "asc" }), sort).toEqual(DEFAULT_AUDIT_SORT);
    }
  });

  it("uses the key's own default direction when dir is missing or junk", () => {
    expect(parseAuditLogSort({ sort: "action" })).toEqual({ key: "action", direction: "asc" });
    expect(parseAuditLogSort({ sort: "action", dir: "up" })).toEqual({ key: "action", direction: "asc" });
    expect(parseAuditLogSort({ sort: "createdAt", dir: "DESC" })).toEqual({ key: "createdAt", direction: "desc" });
  });

  it("reads the first value of a repeated parameter", () => {
    expect(parseAuditLogSort({ sort: ["action", "createdAt"], dir: ["desc", "asc"] })).toEqual({ key: "action", direction: "desc" });
  });
});

describe("auditOrderBy", () => {
  it("always ends with id in the sort's direction, so the cursor stays stable", () => {
    for (const key of AUDIT_SORT_KEYS) {
      for (const direction of ["asc", "desc"] as const) {
        const orderBy = auditOrderBy({ key, direction });
        expect(orderBy[0]).toEqual({ [key]: direction });
        expect(orderBy.at(-1)).toEqual({ id: direction });
      }
    }
  });

  it("keeps today's order by default", () => {
    expect(auditOrderBy(DEFAULT_AUDIT_SORT)).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
  });
});

describe("auditLogHref", () => {
  const filters = { actorId: "u1", entityType: "User", from: "2026-12-01", cursor: "stale-cursor" };

  it("carries the filters and a non-default sort, and drops the filters' cursor", () => {
    expect(auditLogHref({ filters, sort: { key: "action", direction: "asc" } })).toBe(
      "/administracion/bitacora?actorId=u1&entityType=User&from=2026-12-01&sort=action&dir=asc",
    );
  });

  it("leaves the default sort out of the URL", () => {
    expect(auditLogHref({ filters: {} })).toBe("/administracion/bitacora");
    expect(auditLogHref({ filters: { entityId: "x" }, sort: DEFAULT_AUDIT_SORT })).toBe("/administracion/bitacora?entityId=x");
  });

  it("adds only an explicit cursor (the next-page link), after sort and filters", () => {
    expect(auditLogHref({ filters, sort: { key: "createdAt", direction: "asc" }, cursor: "row-25" })).toBe(
      "/administracion/bitacora?actorId=u1&entityType=User&from=2026-12-01&sort=createdAt&dir=asc&cursor=row-25",
    );
  });
});

describe("auditExportBody", () => {
  it("carries the same filters and sort as the page URL, never the page cursor", async () => {
    const { auditExportBody } = await import("./sort");
    const filters = { actorId: "u1", entityType: "Patient", entityId: "ana@example.com", from: "2026-12-01", to: "2026-12-02", cursor: "c1" };
    expect(auditExportBody({ filters, sort: { key: "action", direction: "desc" } })).toEqual({
      actorId: "u1",
      entityType: "Patient",
      entityId: "ana@example.com",
      from: "2026-12-01",
      to: "2026-12-02",
      sort: "action",
      dir: "desc",
    });
    expect(auditExportBody({ filters: {} })).toEqual({});
  });
});
