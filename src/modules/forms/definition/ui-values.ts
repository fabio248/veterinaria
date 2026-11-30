/**
 * Form state of configurable fields, and the patch a save sends. Pure,
 * shared by the consultation form and «Datos del paciente».
 *
 * - The UI keeps what the user typed: numbers stay text ("38," while typing);
 *   the server normalizes and validates (values.ts).
 * - Only fields of the rendered definition are editable. Stored keys the
 *   definition no longer has (retired fields) are never sent: the server keeps
 *   them and the screen shows them read-only.
 * - A save sends only the keys that differ from the baseline; an emptied
 *   field is sent as null (clear).
 */
import { FIELD_TYPE } from "../constants";
import { allFields, type FormDefinitionV1 } from "./schema";
import type { FieldValues, FieldValuesPatch } from "./values";

export type UiValue =
  | string
  | boolean
  | string[]
  | { other: string }
  | { selected: string[]; other: string }
  | { value: true; detail: string };
export type UiValues = Record<string, UiValue | undefined>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Whether a UI value is "sin registrar". `false` (No) is an answer. */
export function isEmptyUi(value: UiValue | undefined | null): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (isRecord(value) && "selected" in value) return value.selected.length === 0 && value.other.trim() === "";
  if (isRecord(value) && "other" in value) return value.other.trim() === "";
  return false;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function sameUi(a: UiValue | undefined, b: UiValue | undefined): boolean {
  if (isEmptyUi(a) && isEmptyUi(b)) return true;
  return stable(a) === stable(b);
}

/** Stored values as form state, for the fields of `definition` only. */
export function toUiValues(definition: FormDefinitionV1 | null, stored: FieldValues | null | undefined): UiValues {
  const result: UiValues = {};
  if (!definition || !stored) return result;
  for (const field of allFields(definition)) {
    const value = stored[field.key];
    if (value === undefined || value === null) continue;
    result[field.key] = field.type === FIELD_TYPE.NUMBER && typeof value === "number" ? String(value) : (value as UiValue);
  }
  return result;
}

/** The keys that differ from `baseline`, as a save patch (empty = null). */
export function uiPatch(baseline: UiValues, current: UiValues): FieldValuesPatch {
  const patch: FieldValuesPatch = {};
  for (const key of new Set([...Object.keys(baseline), ...Object.keys(current)])) {
    const value = current[key];
    if (sameUi(baseline[key], value)) continue;
    patch[key] = isEmptyUi(value) ? null : (value as FieldValuesPatch[string]);
  }
  return patch;
}
