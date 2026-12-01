import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageContainer, PageHeader, Table } from "@/components/ui";
import { CLINIC_TIME_ZONE, parseAuditLogFilters } from "@/lib/audit/filters";
import { AUDIT_ACTION_LABELS, entityLabel } from "@/lib/audit/labels";
import { listAuditActors, listAuditEntityTypes, listAuditLog, roleNamesById } from "@/lib/audit/queries";
import type { AuditChanges, AuditLogEntry, AuditLogFilters } from "@/lib/audit/types";
import { can, requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { AuditFilters } from "./AuditFilters";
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

function pageHref(filters: AuditLogFilters, cursor?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, cursor })) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `${ROUTES.admin.auditLog}?${query}` : ROUTES.admin.auditLog;
}

export default async function AuditLogPage({ searchParams }: PageProps<"/administracion/bitacora">) {
  const user = await requirePagePermission("audit:read");
  const filters = parseAuditLogFilters(await searchParams);
  const [page, actors, entityTypes, roleNames] = await Promise.all([
    listAuditLog(filters),
    listAuditActors(),
    listAuditEntityTypes(),
    roleNamesById(),
  ]);
  const canManageUsers = can(user, "users:manage");

  return (
    <PageContainer width="lg">
      <PageHeader title="Bitácora" description="Registro de cambios. Horas en hora de El Salvador." />

      <AuditFilters filters={filters} actors={actors} entityTypes={entityTypes} />

      {page.entries.length === 0 ? (
        <EmptyState title="No hay registros con estos filtros." description="Cambia o limpia los filtros para ver más." />
      ) : (
        <Table caption="Registro de cambios" captionHidden alignTop stackOnPhone>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Fecha y hora</th>
              <th scope="col" role="columnheader">Usuario</th>
              <th scope="col" role="columnheader">Acción</th>
              <th scope="col" role="columnheader">Registro</th>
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
                    <span>
                      {entityLabel(entry.entityType)}{" "}
                      {href ? (
                        <Link href={href} className={styles.link}>
                          {entry.entityId.slice(0, 8)}
                        </Link>
                      ) : (
                        <span className={styles.mono}>{entry.entityId}</span>
                      )}
                    </span>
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
            <ButtonLink href={pageHref({ ...filters, cursor: undefined })} variant="ghost" size="sm" iconStart="arrow-left">
              Más recientes
            </ButtonLink>
          )}
          {page.nextCursor && (
            <ButtonLink href={pageHref(filters, page.nextCursor)} variant="ghost" size="sm" iconEnd="arrow-right" className={styles.older}>
              Más antiguos
            </ButtonLink>
          )}
        </nav>
      ) : null}
    </PageContainer>
  );
}
