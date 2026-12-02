import type { FormScope } from "@/generated/prisma/enums";
import { VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { Table } from "@/components/ui";
import { fieldLabel } from "@/lib/audit/labels";
import type { AuditChanges } from "@/lib/audit/types";
import type { FieldDefinition } from "@/modules/forms/definition/schema";
import { formatFieldValue } from "@/modules/forms/definition/values";
import styles from "./bitacora.module.scss";

/** Labels of configurable fields per form, and form versions by id (dynamic expediente). */
export type FormLabels = {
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
};

const FIELD_VALUES = "fieldValues.";
const SCOPE_BY_ENTITY: Record<string, FormScope> = { Consultation: "CONSULTATION", Patient: "PATIENT" };

function configurableField(field: string, entityType: string | undefined, forms: FormLabels | undefined): FieldDefinition | null | undefined {
  if (!field.startsWith(FIELD_VALUES)) return undefined;
  const scope = entityType ? SCOPE_BY_ENTITY[entityType] : undefined;
  return (scope && forms?.fields[scope].get(field.slice(FIELD_VALUES.length))) || null;
}

function label(field: string, entityType: string | undefined, forms: FormLabels | undefined): string {
  const configurable = configurableField(field, entityType, forms);
  if (configurable !== undefined) return configurable ? `${configurable.label} (formulario)` : `Campo del formulario «${field.slice(FIELD_VALUES.length)}»`;
  return fieldLabel(field);
}

function formatValue(field: string, value: unknown, props: ChangesDetailProps): string {
  if (value === null || value === undefined || value === "") return "—";
  const configurable = configurableField(field, props.entityType, props.forms);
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
            <th scope="row">{label(field, props.entityType, props.forms)}</th>
            <td>
              <pre>{formatValue(field, from, props)}</pre>
            </td>
            <td>
              <pre>{formatValue(field, to, props)}</pre>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
