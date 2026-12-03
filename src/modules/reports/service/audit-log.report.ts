import "server-only";

import { auditReportCopy as copy } from "@/i18n/es/reports";
import { formatChanges } from "@/lib/audit/changes-format";
import { CLINIC_TIME_ZONE } from "@/lib/audit/filters";
import { AUDIT_ACTION_LABELS, entityLabel } from "@/lib/audit/labels";
import { listAuditActors, listAuditLog, roleNamesById } from "@/lib/audit/queries";
import { recordKey, resolveRecordLabels } from "@/lib/audit/record-labels";
import type { AuditSort } from "@/lib/audit/sort";
import type { AuditChanges, AuditLogFilters } from "@/lib/audit/types";
import { can } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { loadCapturedFields } from "@/modules/forms/service/audit-labels";
import { getFieldLabelIndex, getFormVersionNames } from "@/modules/forms/service/form.service";
import type { AuditLogReport } from "../documents/AuditLogPdf";
import type { FieldItem } from "../pdf/components";
import { reportMeta } from "./meta";

/** Rows in one printed bitácora. A technical cap; past it the PDF asks to narrow the dates. */
export const AUDIT_REPORT_MAX_ROWS = 1_000;

const dateTimeFormat = new Intl.DateTimeFormat("es-SV", { timeZone: CLINIC_TIME_ZONE, dateStyle: "medium", timeStyle: "medium" });
const dayFormat = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** As the screen: the first 8 characters of a UUID; other ids (emails) whole. */
function displayId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id;
}

function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/**
 * «Bitácora» as a report: the screen's filters and sort, from the first row (the screen's page
 * cursor is ignored), up to AUDIT_REPORT_MAX_ROWS. Labels and changes are read exactly as the
 * screen reads them, with the viewer's permissions. The caller checked `audit:read`.
 */
export async function buildAuditLogReport(
  user: SessionUser,
  filters: AuditLogFilters,
  sort: AuditSort,
  now: Date = new Date(),
): Promise<AuditLogReport> {
  const page = await listAuditLog({ ...filters, cursor: undefined }, { sort, pageSize: AUDIT_REPORT_MAX_ROWS });
  const [labels, captured, actors, roleNames, fieldIndex, versions] = await Promise.all([
    resolveRecordLabels(page.entries, { patients: can(user, "patients:read"), consultations: can(user, "consultations:read") }),
    loadCapturedFields(page.entries),
    filters.actorId ? listAuditActors() : Promise.resolve([]),
    roleNamesById(),
    getFieldLabelIndex(),
    getFormVersionNames(),
  ]);
  const forms = { fields: fieldIndex, versions };

  const filterItems: FieldItem[] = [];
  if (filters.actorId) filterItems.push({ label: copy.actor, value: actors.find((actor) => actor.id === filters.actorId)?.name ?? filters.actorId });
  if (filters.entityType) filterItems.push({ label: copy.entityType, value: entityLabel(filters.entityType) });
  if (filters.entityId) filterItems.push({ label: copy.entityId, value: filters.entityId });
  if (filters.from) filterItems.push({ label: copy.from, value: formatDay(filters.from) });
  if (filters.to) filterItems.push({ label: copy.to, value: formatDay(filters.to) });

  return {
    meta: reportMeta(user, now),
    filters: filterItems,
    sort: copy.sortLabel(sort.key, sort.direction),
    capped: page.nextCursor !== null,
    rows: page.entries.map((entry) => {
      const type = entityLabel(entry.entityType);
      const label = labels.get(recordKey(entry.entityType, entry.entityId));
      return {
        id: entry.id,
        when: dateTimeFormat.format(entry.createdAt),
        actor: entry.actor?.name ?? null,
        action: AUDIT_ACTION_LABELS[entry.action],
        record: label ? `${type} · ${label} ${displayId(entry.entityId)}` : `${type} ${entry.entityId}`,
        changes: formatChanges(entry.changes as AuditChanges, {
          roleNames,
          entityType: entry.entityType,
          forms,
          captured: captured.get(entry.id),
        }),
        ip: entry.ip,
      };
    }),
  };
}
