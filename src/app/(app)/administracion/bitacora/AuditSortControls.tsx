"use client";

import { useRouter } from "next/navigation";
import { SortableHeader, SortSheet, type SortField } from "@/components/ui";
import { uiCopy } from "@/i18n/es/ui";
import { AUDIT_SORT_DEFAULT_DIRECTION, AUDIT_SORT_KEYS, auditLogHref, type AuditSort, type AuditSortKey } from "@/lib/audit/sort-url";
import type { AuditLogFilters } from "@/lib/audit/types";

/**
 * The sortable columns (the allowlist in `@/lib/audit/sort-url`). Actions and record types are sorted
 * by their stored value, not by their Spanish label, so their directions say what comes first
 * instead of claiming «A–Z».
 */
const FIELDS_BY_KEY: Record<AuditSortKey, SortField<AuditSortKey>> = {
  createdAt: {
    key: "createdAt",
    label: "Fecha y hora",
    defaultDirection: AUDIT_SORT_DEFAULT_DIRECTION.createdAt,
    directionLabels: uiCopy.sort.chronological,
  },
  action: {
    key: "action",
    label: "Acción",
    defaultDirection: AUDIT_SORT_DEFAULT_DIRECTION.action,
    directionLabels: { asc: "creaciones primero", desc: "inicios de sesión primero" },
  },
  entityType: {
    key: "entityType",
    label: "Registro",
    defaultDirection: AUDIT_SORT_DEFAULT_DIRECTION.entityType,
    directionLabels: { asc: "agrupado por tipo", desc: "agrupado por tipo, inverso" },
  },
};

/** In the allowlist's order (the sheet's options and the columns left to right). */
export const AUDIT_SORT_FIELDS: readonly SortField<AuditSortKey>[] = AUDIT_SORT_KEYS.map((key) => FIELDS_BY_KEY[key]);

export function auditSortField(key: AuditSortKey): SortField<AuditSortKey> {
  return FIELDS_BY_KEY[key];
}

type SortControlProps = {
  /** Current sort, parsed from the URL on the server. */
  sort: AuditSort;
  /** Current filters: kept in the new URL. The cursor is dropped, so the first page loads. */
  filters: AuditLogFilters;
};

function useSortNavigation(filters: AuditLogFilters) {
  const router = useRouter();
  return (next: AuditSort) => router.push(auditLogHref({ filters, sort: next }));
}

/** A column header that sorts the bitácora in the query, through the URL (tablet and up). */
export function AuditSortHeader({ field, sort, filters }: SortControlProps & { field: AuditSortKey }) {
  const navigate = useSortNavigation(filters);
  return <SortableHeader field={auditSortField(field)} value={sort} onChange={navigate} />;
}

/** The «Orden» chip and sheet on phones, driving the same URL as the headers. */
export function AuditSortSheet({ sort, filters }: SortControlProps) {
  const navigate = useSortNavigation(filters);
  return <SortSheet fields={AUDIT_SORT_FIELDS} value={sort} onChange={navigate} phoneOnly />;
}
