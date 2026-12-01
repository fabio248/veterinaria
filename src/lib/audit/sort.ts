import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ROUTES } from "@/lib/routes";
import type { AuditLogFilters } from "./types";

/**
 * Sorting of the bitácora, done in the query (the log is cursor-paginated, so sorting only the
 * loaded page would mislead). Pure: shared by the server page, the query and the client sort
 * controls, which build URLs with `auditLogHref`.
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

const sortKey = z.enum(AUDIT_SORT_KEYS);
const direction = z.enum(["asc", "desc"]);

type SearchParams = Record<string, string | string[] | undefined>;

function first(searchParams: SearchParams, key: string): string | undefined {
  const value = searchParams[key];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Reads the sort from the URL. Never throws: an unknown or missing `sort` means the default
 * order, and an unknown or missing `dir` means that key's default direction.
 */
export function parseAuditLogSort(searchParams: SearchParams): AuditSort {
  const key = sortKey.safeParse(first(searchParams, AUDIT_SORT_PARAMS.key));
  if (!key.success) return DEFAULT_AUDIT_SORT;
  const dir = direction.safeParse(first(searchParams, AUDIT_SORT_PARAMS.direction));
  return { key: key.data, direction: dir.success ? dir.data : AUDIT_SORT_DEFAULT_DIRECTION[key.data] };
}

/**
 * The Prisma `orderBy` for a sort. Always ends with `id` in the sort's direction, so the order is
 * total and the cursor (an id) stays stable. Within an action or record type, newest first;
 * the record type also groups the rows of one record together.
 */
export function auditOrderBy({ key, direction }: AuditSort): Prisma.AuditLogOrderByWithRelationInput[] {
  switch (key) {
    case "createdAt":
      return [{ createdAt: direction }, { id: direction }];
    case "action":
      return [{ action: direction }, { createdAt: "desc" }, { id: direction }];
    case "entityType":
      return [{ entityType: direction }, { entityId: direction }, { createdAt: "desc" }, { id: direction }];
  }
}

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
