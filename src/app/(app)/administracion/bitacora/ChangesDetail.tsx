import type { FormScope } from "@/generated/prisma/enums";
import { VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { Table } from "@/components/ui";
import { fieldLabel } from "@/lib/audit/labels";
import type { AuditChanges } from "@/lib/audit/types";
import type { FieldDefinition } from "@/modules/forms/definition/schema";
import type { CapturedFields } from "@/modules/forms/service/audit-labels";
import { formatFieldValue } from "@/modules/forms/definition/values";
import styles from "./bitacora.module.scss";

/** Labels of configurable fields per form, and form versions by id (dynamic expediente). */
export type FormLabels = {
  /** Current labels: only a fallback, for rows whose form version can't be told (see `captured`). */
  fields: Record<FormScope, ReadonlyMap<string, FieldDefinition>>;
  versions: ReadonlyMap<string, { number: number; name: string }>;
};

export type ChangesDetailProps = {
  changes: AuditChanges;
  /** Role id → name, so ROLE_CHANGE rows show names instead of ids. */
  roleNames: Map<string, string>;
  /** The changed record's model, to read configurable fields with the right form. */
  entityType?: string;
  forms?: FormLabels;
  /** This row's configurable fields as they were when the values were captured. */
  captured?: CapturedFields;
};

const FIELD_VALUES = "fieldValues.";
const SCOPE_BY_ENTITY: Record<string, FormScope> = { Consultation: "CONSULTATION", Patient: "PATIENT" };

/**
 * The definition of a configurable field (`fieldValues.<key>`) for one side of
 * the row: the form version it was captured with (`captured`), or, only when
 * that version is unknown, the field's current definition. Undefined for other fields.
 */
function configurableField(field: string, props: ChangesDetailProps, side: "before" | "after"): FieldDefinition | null | undefined {
  if (!field.startsWith(FIELD_VALUES)) return undefined;
  const key = field.slice(FIELD_VALUES.length);
  const captured = props.captured?.[side]?.get(key) ?? props.captured?.[side === "before" ? "after" : "before"]?.get(key);
  if (captured) return captured;
  // Fallback: version unknown (e.g. a row written before versions were logged): today's label.
  const scope = props.entityType ? SCOPE_BY_ENTITY[props.entityType] : undefined;
  return (scope && props.forms?.fields[scope].get(key)) || null;
}

function label(field: string, props: ChangesDetailProps): string {
  const configurable = configurableField(field, props, "after");
  if (configurable !== undefined) return configurable ? `${configurable.label} (formulario)` : `Campo del formulario «${field.slice(FIELD_VALUES.length)}»`;
  return fieldLabel(field);
}

function formatValue(field: string, value: unknown, props: ChangesDetailProps, side: "before" | "after"): string {
  if (value === null || value === undefined || value === "") return "—";
  const configurable = configurableField(field, props, side);
  if (configurable !== undefined) return formatFieldValue(configurable ?? undefined, value);
  if (field === "roleId" && typeof value === "string") return props.roleNames.get(value) ?? value;
  if (field === "reasons" && Array.isArray(value)) {
    return value.length > 0 ? value.map((reason) => VISIT_REASON_LABEL[reason as keyof typeof VISIT_REASON_LABEL] ?? String(reason)).join(", ") : "—";
  }
  if (field === "formVersionId" && typeof value === "string") {
    const version = props.forms?.versions.get(value);
    return version ? `«${version.name}», versión ${version.number}` : value;
  }
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/** The from → to diff of one audit row. */
export function ChangesDetail(props: ChangesDetailProps) {
  const fields = Object.entries(props.changes);
  if (fields.length === 0) return <p className={styles.muted}>Sin cambios de campos.</p>;

  return (
    <Table caption="Cambios" captionHidden density="compact" alignTop className={styles.changes}>
      <thead>
        <tr>
          <th scope="col">Campo</th>
          <th scope="col">Antes</th>
          <th scope="col">Después</th>
        </tr>
      </thead>
      <tbody>
        {fields.map(([field, { from, to }]) => (
          <tr key={field}>
            <th scope="row">{label(field, props)}</th>
            <td>
              <pre>{formatValue(field, from, props, "before")}</pre>
            </td>
            <td>
              <pre>{formatValue(field, to, props, "after")}</pre>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
