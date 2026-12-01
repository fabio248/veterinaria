import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageContainer, PageHeader, Table } from "@/components/ui";
import { CLINIC_TIME_ZONE, parseAuditLogFilters } from "@/lib/audit/filters";
import { AUDIT_ACTION_LABELS, entityLabel } from "@/lib/audit/labels";
import { listAuditActors, listAuditEntityTypes, listAuditLog, roleNamesById } from "@/lib/audit/queries";
import { recordKey, resolveRecordLabels } from "@/lib/audit/record-labels";
import { auditLogHref, parseAuditLogSort, type AuditSort } from "@/lib/audit/sort";
import type { AuditChanges, AuditLogEntry } from "@/lib/audit/types";
import { can, requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { AuditFilters } from "./AuditFilters";
import { AuditSortHeader, AuditSortSheet } from "./AuditSortControls";
import styles from "./bitacora.module.scss";
import { ChangesDetail } from "./ChangesDetail";

export const metadata: Metadata = { title: "Bitácora · Veterinaria" };

const dateTimeFormat = new Intl.DateTimeFormat("es-SV", {
  timeZone: CLINIC_TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "medium",
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Link to the changed record, when there is a page for it. */
function entityHref(entry: AuditLogEntry, canManageUsers: boolean): string | null {
  if (entry.entityType === "User" && canManageUsers && UUID.test(entry.entityId)) {
    return ROUTES.admin.user(entry.entityId);
  }
  return null;
}

/** Ids are long UUIDs: the first 8 characters identify a row on screen. Other ids (emails) stay whole. */
function displayId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id;
}

/**
 * «Usuario · Médico Dev» plus the short id, or the type and the full id when the record has no
 * label (not found, or not visible to the viewer). Linked when the record has a page.
 */
function RecordLabel({ entry, label, href }: { entry: AuditLogEntry; label: string | undefined; href: string | null }) {
  const type = entityLabel(entry.entityType);
  if (!label) {
    return (
      <span className={styles.record}>
        {type}{" "}
        {href ? (
          <Link href={href} className={styles.link}>
            {displayId(entry.entityId)}
          </Link>
        ) : (
          <span className={styles.mono}>{entry.entityId}</span>
        )}
      </span>
    );
  }
  const name = `${type} · ${label}`;
  return (
    <span className={styles.record}>
      {href ? (
        <Link href={href} className={styles.link}>
          {name}
        </Link>
      ) : (
        <span className={styles.record__name}>{name}</span>
      )}{" "}
      <span className={styles.mono}>{displayId(entry.entityId)}</span>
    </span>
  );
}

/** The pagination links say where they go in time when the log is sorted by date. */
function paginationLabels(sort: AuditSort): { first: string; next: string } {
  if (sort.key !== "createdAt") return { first: "Ir al inicio", next: "Siguientes" };
  return sort.direction === "desc"
    ? { first: "Más recientes", next: "Más antiguos" }
    : { first: "Más antiguos", next: "Más recientes" };
}

export default async function AuditLogPage({ searchParams }: PageProps<"/administracion/bitacora">) {
  const user = await requirePagePermission("audit:read");
  const params = await searchParams;
  const filters = parseAuditLogFilters(params);
  const sort = parseAuditLogSort(params);
  const [page, actors, entityTypes, roleNames] = await Promise.all([
    listAuditLog(filters, { sort }),
    listAuditActors(),
    listAuditEntityTypes(),
    roleNamesById(),
  ]);
  const canManageUsers = can(user, "users:manage");
  const labels = await resolveRecordLabels(page.entries, {
    patients: can(user, "patients:read"),
    consultations: can(user, "consultations:read"),
  });
  const pagination = paginationLabels(sort);

  return (
    <PageContainer width="lg">
      <PageHeader title="Bitácora" description="Registro de cambios. Horas en hora de El Salvador." />

      <AuditFilters filters={filters} sort={sort} actors={actors} entityTypes={entityTypes} />

      <AuditSortSheet sort={sort} filters={filters} />

      {page.entries.length === 0 ? (
        <EmptyState title="No hay registros con estos filtros." description="Cambia o limpia los filtros para ver más." />
      ) : (
        <Table caption="Registro de cambios" captionHidden alignTop stackOnPhone>
          <thead role="rowgroup">
            <tr role="row">
              <AuditSortHeader field="createdAt" sort={sort} filters={filters} />
              <th scope="col" role="columnheader">Usuario</th>
              <AuditSortHeader field="action" sort={sort} filters={filters} />
              <AuditSortHeader field="entityType" sort={sort} filters={filters} />
              <th scope="col" role="columnheader">Detalle</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.entries.map((entry) => {
              const href = entityHref(entry, canManageUsers);
              return (
                <tr key={entry.id} role="row">
                  <td role="cell" className={styles.nowrap}>
                    <time dateTime={entry.createdAt.toISOString()}>{dateTimeFormat.format(entry.createdAt)}</time>
                  </td>
                  <td role="cell" data-label="Usuario">
                    {entry.actor?.name ?? <span className={styles.muted}>Sistema / sin sesión</span>}
                  </td>
                  <td role="cell" data-label="Acción">
                    {AUDIT_ACTION_LABELS[entry.action]}
                  </td>
                  <td role="cell" data-label="Registro">
                    <RecordLabel entry={entry} label={labels.get(recordKey(entry.entityType, entry.entityId))} href={href} />
                  </td>
                  <td role="cell" data-label="Detalle">
                    <details className={styles.details}>
                      <summary>Ver cambios</summary>
                      <ChangesDetail changes={entry.changes as AuditChanges} roleNames={roleNames} />
                      {entry.ip && <p className={styles.muted}>IP: {entry.ip}</p>}
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      {filters.cursor || page.nextCursor ? (
        <nav aria-label="Paginación" className={styles.pagination}>
          {filters.cursor && (
            <ButtonLink href={auditLogHref({ filters, sort })} variant="ghost" size="sm" iconStart="arrow-left">
              {pagination.first}
            </ButtonLink>
          )}
          {page.nextCursor && (
            <ButtonLink
              href={auditLogHref({ filters, sort, cursor: page.nextCursor })}
              variant="ghost"
              size="sm"
              iconEnd="arrow-right"
              className={styles.older}
            >
              {pagination.next}
            </ButtonLink>
          )}
        </nav>
      ) : null}
    </PageContainer>
  );
}
