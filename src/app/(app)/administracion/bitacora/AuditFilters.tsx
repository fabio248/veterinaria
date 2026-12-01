import { Button, ButtonLink, Card, Field, Input, Select } from "@/components/ui";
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
    <Card padding="sm">
      <form method="get" action={ROUTES.admin.auditLog} className={styles.filters} aria-label="Filtros">
        <Field id="actorId" label="Usuario">
          <Select name="actorId" defaultValue={filters.actorId ?? ""}>
            <option value="">Todos</option>
            {actors.map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actor.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="entityType" label="Tipo de registro">
          <Select name="entityType" defaultValue={filters.entityType ?? ""}>
            <option value="">Todos</option>
            {entityTypes.map((type) => (
              <option key={type} value={type}>
                {entityLabel(type)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="entityId" label="ID del registro">
          <Input name="entityId" defaultValue={filters.entityId ?? ""} autoComplete="off" />
        </Field>
        <Field id="from" label="Desde">
          <Input name="from" type="date" defaultValue={filters.from ?? ""} />
        </Field>
        <Field id="to" label="Hasta">
          <Input name="to" type="date" defaultValue={filters.to ?? ""} />
        </Field>
        <div className={styles["filter-actions"]}>
          <Button type="submit">Filtrar</Button>
          <ButtonLink href={ROUTES.admin.auditLog} variant="ghost">
            Limpiar
          </ButtonLink>
        </div>
      </form>
    </Card>
  );
}
