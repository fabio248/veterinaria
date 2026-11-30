import type { Metadata } from "next";
import Link from "next/link";
import { CLINIC_TIME_ZONE, parseAuditLogFilters } from "@/lib/audit/filters";
import { AUDIT_ACTION_LABELS, entityLabel } from "@/lib/audit/labels";
import { listAuditActors, listAuditEntityTypes, listAuditLog, roleNamesById } from "@/lib/audit/queries";
import type { AuditChanges, AuditLogEntry, AuditLogFilters } from "@/lib/audit/types";
import { can, requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { AuditFilters } from "./AuditFilters";
import styles from "./bitacora.module.scss";
import { ChangesDetail, type FormLabels } from "./ChangesDetail";
import { getFieldLabelIndex, getFormVersionNames } from "@/modules/forms/service/form.service";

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
  const [page, actors, entityTypes, roleNames, fieldIndex, versions] = await Promise.all([
    listAuditLog(filters),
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

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1>Bitácora</h1>
        <p className={styles.muted}>Registro de cambios. Horas en hora de El Salvador.</p>
      </div>

      <AuditFilters filters={filters} actors={actors} entityTypes={entityTypes} />

      {page.entries.length === 0 ? (
        <p className={styles.empty}>No hay registros con estos filtros.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Fecha y hora</th>
                <th scope="col">Usuario</th>
                <th scope="col">Acción</th>
                <th scope="col">Registro</th>
                <th scope="col">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {page.entries.map((entry) => {
                const href = entityHref(entry, canManageUsers);
                return (
                  <tr key={entry.id}>
                    <td>
                      <time dateTime={entry.createdAt.toISOString()}>{dateTimeFormat.format(entry.createdAt)}</time>
                    </td>
                    <td>{entry.actor?.name ?? <span className={styles.muted}>Sistema / sin sesión</span>}</td>
                    <td>{AUDIT_ACTION_LABELS[entry.action]}</td>
                    <td>
                      {entityLabel(entry.entityType)}{" "}
                      {href ? (
                        <Link href={href}>{entry.entityId.slice(0, 8)}</Link>
                      ) : (
                        <span className={styles.mono}>{entry.entityId}</span>
                      )}
                    </td>
                    <td>
                      <details>
                        <summary>Ver cambios</summary>
                        <ChangesDetail changes={entry.changes as AuditChanges} roleNames={roleNames} entityType={entry.entityType} forms={forms} />
                        {entry.ip && <p className={styles.muted}>IP: {entry.ip}</p>}
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <nav aria-label="Paginación" className={styles.pagination}>
        {filters.cursor && (
          <Link href={pageHref({ ...filters, cursor: undefined })} className={styles.ghost}>
            ← Más recientes
          </Link>
        )}
        {page.nextCursor && (
          <Link href={pageHref(filters, page.nextCursor)} className={styles.ghost}>
            Más antiguos →
          </Link>
        )}
      </nav>
    </div>
  );
}
