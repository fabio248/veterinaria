/**
 * Values of configurable fields (`fieldValues` JSON on consultations and
 * patients): validation against a definition, patch merging, the "required"
 * rule and display. Pure, shared with the browser.
 *
 * Stored shape: `{ [fieldKey]: value }`; an absent key means «sin registrar».
 *
 * | type        | value                                                        |
 * |-------------|--------------------------------------------------------------|
 * | short/long  | string (trimmed, non-blank)                                  |
 * | number      | number, in the field's unit                                  |
 * | date        | "YYYY-MM-DD"                                                 |
 * | boolean     | true / false, or { value: true, detail } (detailWhenYes)     |
 * | select      | option key, or { other: "texto" } («Otro»)                   |
 * | multiselect | option keys, or { selected: [...], other: "texto" }          |
 *
 * Values are always read with the definition they were captured with, so a
 * key, an option or a label that was later retired still renders.
 */
import { CHOICE_TYPES, DATE_PATTERN, FIELD_TYPE, FORM_LIMITS } from "../constants";
import { fieldsByKey, type FieldDefinition, type FormDefinitionV1 } from "./schema";

export type BooleanValue = boolean | { value: true; detail: string };
export type SelectValue = string | { other: string };
export type MultiselectValue = string[] | { selected: string[]; other: string };
export type FieldValue = string | number | BooleanValue | SelectValue | MultiselectValue;
export type FieldValues = Record<string, FieldValue>;
/** A save request: `null` clears a field, absent keys are kept. */
export type FieldValuesPatch = Record<string, FieldValue | null>;
/** `fieldValues.<key>` → messages (Spanish, never the submitted value). */
export type FieldValueErrors = Record<string, string[]>;

export const FIELD_VALUES_ERROR_PREFIX = "fieldValues.";

export function fieldErrorKey(fieldKey: string): string {
  return `${FIELD_VALUES_ERROR_PREFIX}${fieldKey}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Stored JSON as FieldValues (anything that isn't an object reads as empty). */
export function asFieldValues(value: unknown): FieldValues {
  return isRecord(value) ? (value as FieldValues) : {};
}

// ---------------------------------------------------------------------------
// Normalizing one value (validation + canonical form)
// ---------------------------------------------------------------------------

type Normalized = { ok: true; value: FieldValue | null } | { ok: false; message: string };

const fail = (message: string): Normalized => ({ ok: false, message });

function text(value: unknown, max: number): string | null | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length > max) return undefined;
  return trimmed === "" ? null : trimmed;
}

function validDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Validates `raw` for `field` and returns its canonical stored form, or null
 * when the answer is empty (which clears it). Option keys must exist in this
 * definition: a retired option can't be picked again.
 */
export function normalizeFieldValue(field: FieldDefinition, raw: unknown): Normalized {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const name = `«${field.label}»`;

  switch (field.type) {
    case FIELD_TYPE.SHORT_TEXT:
    case FIELD_TYPE.LONG_TEXT: {
      const max = field.type === FIELD_TYPE.SHORT_TEXT ? FORM_LIMITS.shortText : FORM_LIMITS.longText;
      const value = text(raw, max);
      if (value === undefined) return fail(`${name}: texto de máximo ${max.toLocaleString("es-SV")} caracteres.`);
      return { ok: true, value };
    }
    case FIELD_TYPE.NUMBER: {
      let value = raw;
      if (typeof value === "string") {
        const cleaned = value.trim().replace(",", ".");
        if (cleaned === "") return { ok: true, value: null };
        value = Number(cleaned);
      }
      if (typeof value !== "number" || !Number.isFinite(value)) return fail(`${name} debe ser un número.`);
      if (Math.abs(value) > FORM_LIMITS.numberAbs) return fail(`${name} es demasiado grande.`);
      if (field.integer && !Number.isInteger(value)) return fail(`${name} debe ser un número entero.`);
      if (field.min !== undefined && value < field.min) return fail(`${name} debe ser al menos ${field.min}.`);
      if (field.max !== undefined && value > field.max) return fail(`${name} debe ser como máximo ${field.max}.`);
      return { ok: true, value };
    }
    case FIELD_TYPE.DATE: {
      if (typeof raw !== "string") return fail(`${name} debe ser una fecha.`);
      if (raw.trim() === "") return { ok: true, value: null };
      if (!validDate(raw.trim())) return fail(`${name} debe ser una fecha válida (AAAA-MM-DD).`);
      return { ok: true, value: raw.trim() };
    }
    case FIELD_TYPE.BOOLEAN: {
      if (typeof raw === "boolean") return { ok: true, value: raw };
      if (isRecord(raw) && raw.value === true) {
        const detail = text(raw.detail ?? "", FORM_LIMITS.longText);
        if (detail === undefined) return fail(`${name}: el detalle no es válido.`);
        return { ok: true, value: detail ? { value: true, detail } : true };
      }
      return fail(`${name} debe ser Sí o No.`);
    }
    case FIELD_TYPE.SELECT: {
      const keys = new Set((field.options ?? []).map((option) => option.key));
      if (typeof raw === "string") {
        if (raw === "") return { ok: true, value: null };
        return keys.has(raw) ? { ok: true, value: raw } : fail(`${name}: esa opción no existe.`);
      }
      if (isRecord(raw) && field.allowOther) {
        const other = text(raw.other, FORM_LIMITS.shortText);
        if (other === undefined) return fail(`${name}: «Otro» no es válido.`);
        return { ok: true, value: other ? { other } : null };
      }
      return fail(`${name}: elige una opción.`);
    }
    case FIELD_TYPE.MULTISELECT: {
      let selected: unknown = raw;
      let other: string | null = null;
      if (isRecord(raw)) {
        if (!field.allowOther && raw.other) return fail(`${name}: no admite «Otro».`);
        const parsed = text(raw.other ?? "", FORM_LIMITS.shortText);
        if (parsed === undefined) return fail(`${name}: «Otro» no es válido.`);
        other = parsed;
        selected = raw.selected ?? [];
      }
      if (!Array.isArray(selected) || !selected.every((item) => typeof item === "string")) {
        return fail(`${name}: selección inválida.`);
      }
      const options = field.options ?? [];
      const known = new Map(options.map((option) => [option.key, option]));
      const unique = [...new Set(selected as string[])];
      if (unique.some((item) => !known.has(item))) return fail(`${name}: alguna opción no existe.`);
      const exclusive = unique.filter((item) => known.get(item)?.exclusive);
      if (exclusive.length > 0 && (unique.length > 1 || other)) {
        return fail(`${name}: «${known.get(exclusive[0])!.label}» no se puede combinar con otras opciones.`);
      }
      // Canonical order = the definition's order.
      const ordered = options.map((option) => option.key).filter((item) => unique.includes(item));
      if (other) return { ok: true, value: { selected: ordered, other } };
      return { ok: true, value: ordered.length > 0 ? ordered : null };
    }
  }
}

/**
 * Validates a patch against `definition`. Every key must be a field of this
 * definition (retired keys can't be written). Returns the canonical patch
 * (empty answers become null = clear) or per-field errors.
 */
export function validateFieldValuesPatch(
  definition: FormDefinitionV1,
  patch: unknown,
): { ok: true; patch: FieldValuesPatch } | { ok: false; errors: FieldValueErrors } {
  if (!isRecord(patch)) return { ok: false, errors: { fieldValues: ["Los datos del formulario no tienen el formato esperado."] } };
  const fields = fieldsByKey(definition);
  const errors: FieldValueErrors = {};
  const normalized: FieldValuesPatch = {};
  let unknown = 0;
  for (const [key, raw] of Object.entries(patch)) {
    const field = fields.get(key);
    if (!field) {
      unknown += 1;
      continue;
    }
    const result = normalizeFieldValue(field, raw);
    if (result.ok) normalized[key] = result.value;
    else errors[fieldErrorKey(key)] = [result.message];
  }
  if (unknown > 0) {
    // Key names come from the client: count them, never echo them.
    errors.fieldValues = [unknown === 1 ? "1 campo no pertenece a este formulario." : `${unknown} campos no pertenecen a este formulario.`];
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, patch: normalized };
}

/** Applies a validated patch: null removes the key, anything else sets it. Retired keys are kept. */
export function mergeFieldValues(stored: FieldValues, patch: FieldValuesPatch): FieldValues {
  const next: FieldValues = { ...stored };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return next;
}

/** Whether a stored value counts as answered. `false` (No) is an answer. */
export function hasAnswer(value: FieldValue | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value) && "selected" in value) return value.selected.length > 0 || value.other.trim() !== "";
  return true;
}

/** Required fields of `definition` without an answer in `values`, in display order. */
export function missingRequired(definition: FormDefinitionV1, values: FieldValues): FieldDefinition[] {
  return definition.sections.flatMap((section) => section.fields).filter((field) => field.required && !hasAnswer(values[field.key]));
}

export function missingRequiredErrors(missing: FieldDefinition[], verb: string): FieldValueErrors {
  return Object.fromEntries(missing.map((field) => [fieldErrorKey(field.key), [`Responde «${field.label}» ${verb}.`]]));
}

/** Keys stored in `values` that `definition` doesn't have (retired fields): kept, shown read-only. */
export function retiredKeys(definition: FormDefinitionV1, values: FieldValues): string[] {
  const fields = fieldsByKey(definition);
  return Object.keys(values).filter((key) => !fields.has(key));
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

function formatNumber(value: number): string {
  return value.toLocaleString("es-SV", { maximumFractionDigits: 6 });
}

function formatDate(value: string): string {
  if (!validDate(value)) return value;
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * A stored value as text, with the labels of `field` (the definition it was
 * captured with). Unknown options (e.g. a corrupted key) show the raw key, so
 * nothing is hidden.
 */
export function formatFieldValue(field: FieldDefinition | undefined, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const optionLabel = (key: string) => field?.options?.find((option) => option.key === key)?.label ?? key;

  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "number") return field?.unit ? `${formatNumber(value)} ${field.unit}` : formatNumber(value);
  if (typeof value === "string") {
    if (field?.type === FIELD_TYPE.DATE) return formatDate(value);
    if (field && CHOICE_TYPES.has(field.type)) return optionLabel(value);
    return value;
  }
  if (Array.isArray(value)) return value.length > 0 ? value.map((item) => optionLabel(String(item))).join(", ") : "—";
  if (isRecord(value)) {
    if (value.value === true) return typeof value.detail === "string" && value.detail ? `Sí: ${value.detail}` : "Sí";
    if (Array.isArray(value.selected)) {
      const parts = value.selected.map((item) => optionLabel(String(item)));
      if (typeof value.other === "string" && value.other) parts.push(`Otro: ${value.other}`);
      return parts.length > 0 ? parts.join(", ") : "—";
    }
    if (typeof value.other === "string") return `Otro: ${value.other}`;
  }
  return JSON.stringify(value);
}
