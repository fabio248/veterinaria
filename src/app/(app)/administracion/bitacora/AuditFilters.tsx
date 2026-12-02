import { Button, ButtonLink, Card, Field, Input, Select } from "@/components/ui";
import { entityLabel } from "@/lib/audit/labels";
import { AUDIT_SORT_PARAMS, auditLogHref, isDefaultAuditSort, type AuditSort } from "@/lib/audit/sort-url";
import type { AuditActorOption, AuditLogFilters } from "@/lib/audit/types";
import { ROUTES } from "@/lib/routes";
import styles from "./bitacora.module.scss";

export type AuditFiltersProps = {
  filters: AuditLogFilters;
  /** Kept when filtering (hidden fields); the cursor isn't, so filtering starts at page one. */
  sort: AuditSort;
  actors: readonly AuditActorOption[];
  entityTypes: readonly string[];
  /** Prefix for the field ids, so a second copy (the phone sheet) doesn't repeat them. */
  idPrefix?: string;
  /** `card` (default): its own card, on tablet and up · `plain`: inside a sheet, one field per row. */
  appearance?: "card" | "plain";
};

/** GET form: filters live in the URL so results can be shared and bookmarked. */
export function AuditFilters({ filters, sort, actors, entityTypes, idPrefix = "", appearance = "card" }: AuditFiltersProps) {
  const form = (
    <form
      method="get"
      action={ROUTES.admin.auditLog}
      className={appearance === "card" ? styles.filters : styles["filters--plain"]}
      aria-label="Filtros"
    >
      {isDefaultAuditSort(sort) ? null : (
        <>
          <input type="hidden" name={AUDIT_SORT_PARAMS.key} value={sort.key} />
          <input type="hidden" name={AUDIT_SORT_PARAMS.direction} value={sort.direction} />
        </>
      )}
      <Field id={`${idPrefix}actorId`} label="Usuario">
        <Select name="actorId" defaultValue={filters.actorId ?? ""}>
          <option value="">Todos</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}entityType`} label="Tipo de registro">
        <Select name="entityType" defaultValue={filters.entityType ?? ""}>
          <option value="">Todos</option>
          {entityTypes.map((type) => (
            <option key={type} value={type}>
              {entityLabel(type)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}entityId`} label="ID del registro">
        <Input name="entityId" defaultValue={filters.entityId ?? ""} autoComplete="off" />
      </Field>
      <Field id={`${idPrefix}from`} label="Desde">
        <Input name="from" type="date" defaultValue={filters.from ?? ""} />
      </Field>
      <Field id={`${idPrefix}to`} label="Hasta">
        <Input name="to" type="date" defaultValue={filters.to ?? ""} />
      </Field>
      <div className={styles["filter-actions"]}>
        <Button type="submit">Filtrar</Button>
        <ButtonLink href={auditLogHref({ filters: {}, sort })} variant="ghost">
          Limpiar
        </ButtonLink>
      </div>
    </form>
  );
  return appearance === "card" ? <Card padding="sm">{form}</Card> : form;
}
