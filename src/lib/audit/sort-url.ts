import { ROUTES } from "@/lib/routes";
import type { AuditLogFilters } from "./types";

/**
 * The bitácora's sort keys and the URLs that carry them. Pure and free of zod, so the client sort
 * controls can import it without pulling the validation library into their bundle. The URL parser
 * and the Prisma `orderBy` live in `./sort`, which re-exports everything here for server callers.
 *
 * Allowlist: only these keys ever reach Prisma, each with a fixed `orderBy`. The actor name is
 * not sortable: `actor` is an optional relation (null for system actions and failed logins), and
 * a cursor over a nullable sort value doesn't paginate reliably.
 */
export const AUDIT_SORT_KEYS = ["createdAt", "action", "entityType"] as const;

export type AuditSortKey = (typeof AUDIT_SORT_KEYS)[number];
export type AuditSortDirection = "asc" | "desc";
export type AuditSort = { key: AuditSortKey; direction: AuditSortDirection };

/** Today's order: newest first. Also the fallback for a missing or unknown `sort`. */
export const DEFAULT_AUDIT_SORT: AuditSort = { key: "createdAt", direction: "desc" };

/** Direction a key starts in when it becomes the sort (dates newest first). */
export const AUDIT_SORT_DEFAULT_DIRECTION: Record<AuditSortKey, AuditSortDirection> = {
  createdAt: "desc",
  action: "asc",
  entityType: "asc",
};

/** URL parameter names. */
export const AUDIT_SORT_PARAMS = { key: "sort", direction: "dir" } as const;

export function isDefaultAuditSort(sort: AuditSort): boolean {
  return sort.key === DEFAULT_AUDIT_SORT.key && sort.direction === DEFAULT_AUDIT_SORT.direction;
}

const FILTER_KEYS = ["actorId", "entityType", "entityId", "from", "to"] as const satisfies readonly (keyof AuditLogFilters)[];

/**
 * URL of a bitácora page with these filters and sort. A filter's own `cursor` is ignored: only an
 * explicit `cursor` (the «next page» link) is carried, so changing the sort or a filter always
 * starts again from the first page. The default sort is left out of the URL.
 */
export function auditLogHref({
  filters,
  sort = DEFAULT_AUDIT_SORT,
  cursor,
}: {
  filters: AuditLogFilters;
  sort?: AuditSort;
  cursor?: string;
}): string {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (!isDefaultAuditSort(sort)) {
    params.set(AUDIT_SORT_PARAMS.key, sort.key);
    params.set(AUDIT_SORT_PARAMS.direction, sort.direction);
  }
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  return query ? `${ROUTES.admin.auditLog}?${query}` : ROUTES.admin.auditLog;
}

/**
 * The same filters and sort as `auditLogHref`, as a plain object for a POST body (the PDF report):
 * no page cursor, and nothing that ends up in a URL.
 */
export function auditExportBody({ filters, sort = DEFAULT_AUDIT_SORT }: { filters: AuditLogFilters; sort?: AuditSort }): Record<string, string> {
  const body: Record<string, string> = {};
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value) body[key] = value;
  }
  if (!isDefaultAuditSort(sort)) {
    body[AUDIT_SORT_PARAMS.key] = sort.key;
    body[AUDIT_SORT_PARAMS.direction] = sort.direction;
  }
  return body;
}
