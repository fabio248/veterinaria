import Link from "next/link";
import { entityLabel } from "@/lib/audit/labels";
import type { AuditActorOption, AuditLogFilters } from "@/lib/audit/types";
import { ROUTES } from "@/lib/routes";
import styles from "./bitacora.module.scss";

export type AuditFiltersProps = {
  filters: AuditLogFilters;
  actors: AuditActorOption[];
  entityTypes: string[];
};

/** GET form: filters live in the URL so results can be shared and bookmarked. */
export function AuditFilters({ filters, actors, entityTypes }: AuditFiltersProps) {
  return (
    <form method="get" action={ROUTES.admin.auditLog} className={styles.filters} aria-label="Filtros">
      <div className={styles.field}>
        <label htmlFor="actorId">Usuario</label>
        <select id="actorId" name="actorId" defaultValue={filters.actorId ?? ""}>
          <option value="">Todos</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor="entityType">Tipo de registro</label>
        <select id="entityType" name="entityType" defaultValue={filters.entityType ?? ""}>
          <option value="">Todos</option>
          {entityTypes.map((type) => (
            <option key={type} value={type}>
              {entityLabel(type)}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor="entityId">ID del registro</label>
        <input id="entityId" name="entityId" defaultValue={filters.entityId ?? ""} autoComplete="off" />
      </div>
      <div className={styles.field}>
        <label htmlFor="from">Desde</label>
        <input id="from" name="from" type="date" defaultValue={filters.from ?? ""} />
      </div>
      <div className={styles.field}>
        <label htmlFor="to">Hasta</label>
        <input id="to" name="to" type="date" defaultValue={filters.to ?? ""} />
      </div>
      <div className={styles.filterActions}>
        <button type="submit" className={styles.primary}>
          Filtrar
        </button>
        <Link href={ROUTES.admin.auditLog} className={styles.ghost}>
          Limpiar
        </Link>
      </div>
    </form>
  );
}
