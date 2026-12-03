import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import {
  AUDIT_SORT_DEFAULT_DIRECTION,
  AUDIT_SORT_KEYS,
  AUDIT_SORT_PARAMS,
  DEFAULT_AUDIT_SORT,
  type AuditSort,
} from "./sort-url";

/**
 * Sorting of the bitácora, done in the query (the log is cursor-paginated, so sorting only the
 * loaded page would mislead). Server side: reads the sort from the URL (zod) and turns it into a
 * Prisma `orderBy`. The keys and the URL builder are in `./sort-url` (no zod), which is what
 * client components import; they are re-exported here.
 */
export {
  AUDIT_SORT_DEFAULT_DIRECTION,
  AUDIT_SORT_KEYS,
  AUDIT_SORT_PARAMS,
  DEFAULT_AUDIT_SORT,
  auditExportBody,
  auditLogHref,
  isDefaultAuditSort,
  type AuditSort,
  type AuditSortDirection,
  type AuditSortKey,
} from "./sort-url";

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
