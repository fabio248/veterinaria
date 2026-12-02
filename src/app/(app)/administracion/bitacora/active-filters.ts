import { entityLabel } from "@/lib/audit/labels";
import { auditLogHref, type AuditSort } from "@/lib/audit/sort-url";
import type { AuditActorOption, AuditLogFilters } from "@/lib/audit/types";

/** One applied filter, shown as a removable chip on phones. */
export type ActiveFilterChip = { key: string; label: string; href: string };

const dayFormat = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" });

/** «2026-12-01» → «1 dic 2026» (a calendar day, so formatted in UTC: no shift). */
function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/**
 * The filters in the URL as chips, each linking to the same view without it (same sort, first
 * page). Unknown actor ids still get a chip, so no filter is ever applied invisibly.
 */
export function activeFilterChips(
  filters: AuditLogFilters,
  sort: AuditSort,
  actors: readonly AuditActorOption[],
): ActiveFilterChip[] {
  const without = (key: keyof AuditLogFilters) => auditLogHref({ filters: { ...filters, [key]: undefined }, sort });
  const chips: ActiveFilterChip[] = [];
  if (filters.actorId) {
    const name = actors.find((actor) => actor.id === filters.actorId)?.name ?? filters.actorId;
    chips.push({ key: "actorId", label: `Usuario: ${name}`, href: without("actorId") });
  }
  if (filters.entityType) {
    chips.push({ key: "entityType", label: `Tipo: ${entityLabel(filters.entityType)}`, href: without("entityType") });
  }
  if (filters.entityId) chips.push({ key: "entityId", label: `ID: ${filters.entityId}`, href: without("entityId") });
  if (filters.from) chips.push({ key: "from", label: `Desde ${formatDay(filters.from)}`, href: without("from") });
  if (filters.to) chips.push({ key: "to", label: `Hasta ${formatDay(filters.to)}`, href: without("to") });
  return chips;
}
