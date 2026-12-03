import type { FormScope } from "@/generated/prisma/enums";
import { VISIT_REASON_LABEL } from "@/i18n/es/enums";
import type { FieldDefinition } from "@/modules/forms/definition/schema";
import { formatFieldValue } from "@/modules/forms/definition/values";
import type { CapturedFields } from "@/modules/forms/service/audit-labels";
import { fieldLabel } from "./labels";
import type { AuditChanges } from "./types";

/**
 * How a bitácora row's changes read: field labels and before/after values. Shared by the screen
 * (ChangesDetail) and the PDF report, so both show exactly the same words and the same redactions
 * (values the audit log never stored stay absent in both). Pure.
 */

/** Labels of configurable fields per form, and form versions by id (dynamic expediente). */
export type FormLabels = {
  /** Current labels: only a fallback, for rows whose form version can't be told (see `captured`). */
  fields: Record<FormScope, ReadonlyMap<string, FieldDefinition>>;
  versions: ReadonlyMap<string, { number: number; name: string }>;
};

export type ChangeLabelContext = {
  /** Role id → name, so ROLE_CHANGE rows show names instead of ids. */
  roleNames: Map<string, string>;
  /** The changed record's model, to read configurable fields with the right form. */
  entityType?: string;
  forms?: FormLabels;
  /** This row's configurable fields as they were when the values were captured. */
  captured?: CapturedFields;
};

export type FormattedChange = { field: string; label: string; before: string; after: string };

const FIELD_VALUES = "fieldValues.";
const SCOPE_BY_ENTITY: Record<string, FormScope> = { Consultation: "CONSULTATION", Patient: "PATIENT" };

/**
 * The definition of a configurable field (`fieldValues.<key>`) for one side of
 * the row: the form version it was captured with (`captured`), or, only when
 * that version is unknown, the field's current definition. Undefined for other fields.
 */
function configurableField(field: string, ctx: ChangeLabelContext, side: "before" | "after"): FieldDefinition | null | undefined {
  if (!field.startsWith(FIELD_VALUES)) return undefined;
  const key = field.slice(FIELD_VALUES.length);
  const captured = ctx.captured?.[side]?.get(key) ?? ctx.captured?.[side === "before" ? "after" : "before"]?.get(key);
  if (captured) return captured;
  // Fallback: version unknown (e.g. a row written before versions were logged): today's label.
  const scope = ctx.entityType ? SCOPE_BY_ENTITY[ctx.entityType] : undefined;
  return (scope && ctx.forms?.fields[scope].get(key)) || null;
}

export function changeLabel(field: string, ctx: ChangeLabelContext): string {
  const configurable = configurableField(field, ctx, "after");
  if (configurable !== undefined) return configurable ? `${configurable.label} (formulario)` : `Campo del formulario «${field.slice(FIELD_VALUES.length)}»`;
  return fieldLabel(field);
}

export function changeValue(field: string, value: unknown, ctx: ChangeLabelContext, side: "before" | "after"): string {
  if (value === null || value === undefined || value === "") return "—";
  const configurable = configurableField(field, ctx, side);
  if (configurable !== undefined) return formatFieldValue(configurable ?? undefined, value);
  if (field === "roleId" && typeof value === "string") return ctx.roleNames.get(value) ?? value;
  if (field === "reasons" && Array.isArray(value)) {
    return value.length > 0 ? value.map((reason) => VISIT_REASON_LABEL[reason as keyof typeof VISIT_REASON_LABEL] ?? String(reason)).join(", ") : "—";
  }
  if (field === "formVersionId" && typeof value === "string") {
    const version = ctx.forms?.versions.get(value);
    return version ? `«${version.name}», versión ${version.number}` : value;
  }
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/** Every changed field of a row, in stored order, as the bitácora reads it. */
export function formatChanges(changes: AuditChanges, ctx: ChangeLabelContext): FormattedChange[] {
  return Object.entries(changes).map(([field, { from, to }]) => ({
    field,
    label: changeLabel(field, ctx),
    before: changeValue(field, from, ctx, "before"),
    after: changeValue(field, to, ctx, "after"),
  }));
}
