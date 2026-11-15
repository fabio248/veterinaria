/**
 * Transport normalization of vital signs typed in the UI, applied before the
 * service validates. Not a clinical rule: it only turns text into numbers.
 *
 * - "" (or whitespace) -> null (clears the field).
 * - "38,5" and "38.5" -> 38.5. Comma and dot are both decimal separators; at
 *   most one separator, no thousands grouping ("1.234,5" is left as text).
 * - Anything else that is text is left unchanged, so the schema rejects it
 *   with its own message ("… debe ser un número"). Numbers, null and absent
 *   fields pass through untouched; signs are kept so the schema can apply its
 *   "no negativo" rule.
 *
 * Pure and dependency-free: safe for client components and server actions.
 */
import { CONSULTATION_VITAL_FIELDS } from "../constants";

const DECIMAL_TEXT = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/** A typed decimal as a number, "" as null, unparseable text unchanged. */
export function parseDecimalText(text: string): number | null | string {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!DECIMAL_TEXT.test(trimmed)) return text;
  return Number(trimmed.replace(",", "."));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * A copy of `input` with text vital signs parsed. Any other value (including
 * non-objects) is returned as is, for the schema to accept or reject.
 */
export function normalizeVitalSigns(input: unknown): unknown {
  if (!isPlainObject(input)) return input;
  const output: Record<string, unknown> = { ...input };
  for (const field of CONSULTATION_VITAL_FIELDS) {
    const value = output[field];
    if (typeof value === "string") output[field] = parseDecimalText(value);
  }
  return output;
}
