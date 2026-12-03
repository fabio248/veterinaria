import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, EmptyState, PageContainer, PageHeader, Table } from "@/components/ui";
import { CLINIC_TIME_ZONE, parseAuditLogFilters } from "@/lib/audit/filters";
import { AUDIT_ACTION_LABELS, entityLabel } from "@/lib/audit/labels";
import { listAuditActors, listAuditEntityTypes, listAuditLog, roleNamesById } from "@/lib/audit/queries";
import { recordKey, resolveRecordLabels } from "@/lib/audit/record-labels";
import { auditExportBody, auditLogHref, parseAuditLogSort, type AuditSort } from "@/lib/audit/sort";
import type { AuditAction, AuditChanges, AuditLogEntry } from "@/lib/audit/types";
import { can, requirePagePermission } from "@/lib/auth/authorize";
import { API_ROUTES, ROUTES } from "@/lib/routes";
import { clinicToday } from "@/lib/time/clinic-date";
import { auditReportCopy, reportButtonCopy } from "@/i18n/es/reports";
import { PdfDownloadButton } from "@/modules/reports/components/PdfDownloadButton";
import { activeFilterChips } from "./active-filters";
import { AuditFilters } from "./AuditFilters";
import { AuditPhoneToolbar } from "./AuditPhoneToolbar";
import { AuditSortHeader } from "./AuditSortControls";
import styles from "./bitacora.module.scss";
import { ChangesDetail, type FormLabels } from "./ChangesDetail";
import { getFieldLabelIndex, getFormVersionNames } from "@/modules/forms/service/form.service";
import { loadCapturedFields } from "@/modules/forms/service/audit-labels";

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

/**
 * The action as a badge; the text always names it. Creations get a plus icon but stay neutral (a
 * creation isn't a status, and feedback colors are never decorative); failed logins need attention.
 */
function ActionBadge({ action }: { action: AuditAction }) {
  const label = AUDIT_ACTION_LABELS[action];
  if (action === "CREATE") return <Badge icon="plus">{label}</Badge>;
  if (action === "LOGIN_FAILED") {
    return (
      <Badge tone="warning" icon="warning">
        {label}
      </Badge>
    );
  }
  return <Badge>{label}</Badge>;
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
  const pagePromise = listAuditLog(filters, { sort });
  // The labels only wait for the page of entries, not for the slowest of the other reads.
  const labelsPromise = pagePromise.then((loaded) =>
    resolveRecordLabels(loaded.entries, {
      patients: can(user, "patients:read"),
      consultations: can(user, "consultations:read"),
    }),
  );
  // Configurable fields read with the form version their values were captured with.
  const capturedPromise = pagePromise.then((loaded) => loadCapturedFields(loaded.entries));
  const [page, labels, captured, actors, entityTypes, roleNames, fieldIndex, versions] = await Promise.all([
    pagePromise,
    labelsPromise,
    capturedPromise,
    listAuditActors(),
    listAuditEntityTypes(),
    roleNamesById(),
    getFieldLabelIndex(),
    getFormVersionNames(),
  ]);
  // Configurable fields and form versions read as words, not keys and ids.
  const forms: FormLabels = {
    fields: fieldIndex,
    versions,
  };
  const canManageUsers = can(user, "users:manage");
  const pagination = paginationLabels(sort);

  return (
    <PageContainer width="lg">
      <PageHeader
        title="Bitácora"
        description="Registro de cambios. Horas en hora de El Salvador."
        actions={
          // Every page of these filters, not only the one on screen. The filters go in the body.
          <PdfDownloadButton
            path={API_ROUTES.reports.auditLog}
            body={auditExportBody({ filters, sort })}
            label={reportButtonCopy.auditLog}
            fallbackFileName={auditReportCopy.fileName(clinicToday())}
            size="sm"
          />
        }
      />

      <AuditPhoneToolbar
        filters={filters}
        sort={sort}
        actors={actors}
        entityTypes={entityTypes}
        chips={activeFilterChips(filters, sort, actors)}
      />
      <div className={styles["tablet-up"]}>
        <AuditFilters filters={filters} sort={sort} actors={actors} entityTypes={entityTypes} />
      </div>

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
              const changeCount = Object.keys(entry.changes as AuditChanges).length;
              return (
                <tr key={entry.id} role="row">
                  {/* No data-label: the time is each card's title line on phones. */}
                  <td role="cell" className={styles.when}>
                    <time dateTime={entry.createdAt.toISOString()}>{dateTimeFormat.format(entry.createdAt)}</time>
                  </td>
                  <td role="cell" data-label="Usuario">
                    {entry.actor?.name ?? <span className={styles.muted}>Sistema / sin sesión</span>}
                  </td>
                  <td role="cell" data-label="Acción">
                    <ActionBadge action={entry.action} />
                  </td>
                  <td role="cell" data-label="Registro">
                    <RecordLabel entry={entry} label={labels.get(recordKey(entry.entityType, entry.entityId))} href={href} />
                  </td>
                  <td role="cell" data-label="Detalle">
                    <details className={styles.details}>
                      <summary>{changeCount > 0 ? `Ver cambios (${changeCount})` : "Ver detalle"}</summary>
                      <ChangesDetail changes={entry.changes as AuditChanges} roleNames={roleNames} entityType={entry.entityType} forms={forms} captured={captured.get(entry.id)} />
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
