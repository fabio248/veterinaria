import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { startOfClinicDay, startOfNextClinicDay } from "./filters";
import { auditLogSelect, type AuditActorOption, type AuditLogFilters, type AuditLogPage } from "./types";

export const AUDIT_PAGE_SIZE = 25;

function whereFor(filters: AuditLogFilters): Prisma.AuditLogWhereInput {
  return {
    ...(filters.actorId && { actorId: filters.actorId }),
    ...(filters.entityType && { entityType: filters.entityType }),
    ...(filters.entityId && { entityId: filters.entityId }),
    ...((filters.from || filters.to) && {
      createdAt: {
        ...(filters.from && { gte: startOfClinicDay(filters.from) }),
        ...(filters.to && { lt: startOfNextClinicDay(filters.to) }),
      },
    }),
  };
}

/**
 * One page of the bitácora, newest first. Ordered by (createdAt, id) so
 * pagination stays stable when rows share a timestamp; `cursor` is the id
 * of the last row of the previous page. Callers must have checked `audit:read`.
 */
export async function listAuditLog(
  filters: AuditLogFilters,
  pageSize: number = AUDIT_PAGE_SIZE,
): Promise<AuditLogPage> {
  const rows = await prisma.auditLog.findMany({
    where: whereFor(filters),
    select: auditLogSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
    ...(filters.cursor && { cursor: { id: filters.cursor }, skip: 1 }),
  });
  const hasMore = rows.length > pageSize;
  const entries = hasMore ? rows.slice(0, pageSize) : rows;
  return { entries, nextCursor: hasMore ? entries[entries.length - 1].id : null };
}

/** Users who appear as actors, for the user filter. */
export function listAuditActors(): Promise<AuditActorOption[]> {
  return prisma.user.findMany({
    where: { auditLogs: { some: {} } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/** Entity types present in the log, for the entity filter. */
export async function listAuditEntityTypes(): Promise<string[]> {
  // groupBy runs as SQL GROUP BY (findMany's `distinct` may dedupe in memory).
  const rows = await prisma.auditLog.groupBy({ by: ["entityType"], orderBy: { entityType: "asc" } });
  return rows.map((row) => row.entityType);
}

/** Role id → name, to show role changes readably. */
export async function roleNamesById(): Promise<Map<string, string>> {
  const roles = await prisma.role.findMany({ select: { id: true, name: true } });
  return new Map(roles.map((role) => [role.id, role.name]));
}
