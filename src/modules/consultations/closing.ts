/**
 * The closing rule as field errors. Pure and free of zod, so the edit form can
 * run the same check as the server without pulling the validation library into
 * the client bundle. `schema/consultation.schema.ts` re-exports it.
 */
import { CLOSING_REQUIRED_FIELDS, type ClosingRequiredField } from "./constants";
import type { ConsultationFieldErrors } from "./errors";
import type { ConsultationChanges } from "./schema/consultation.schema";

const CLOSING_MESSAGES: Record<ClosingRequiredField, string> = {
  chiefComplaint: "Escribe el motivo de consulta para cerrarla.",
  diagnosis: "Escribe el diagnóstico para cerrar la consulta (puede ser provisional).",
  plan: "Escribe el plan para cerrar la consulta (puede ser provisional).",
};

export type ClosingSnapshot = Record<ClosingRequiredField, string | null>;

/**
 * Field errors for closing, on the merged state: a field sent in `changes`
 * (including null) replaces the stored one; an absent field keeps it.
 * Vital signs are never required. Returns null when the consultation can close.
 */
export function closingFieldErrors(stored: ClosingSnapshot, changes: ConsultationChanges): ConsultationFieldErrors | null {
  const errors: ConsultationFieldErrors = {};
  for (const field of CLOSING_REQUIRED_FIELDS) {
    const value = changes[field] !== undefined ? changes[field] : stored[field];
    if (!value || value.trim() === "") errors[field] = [CLOSING_MESSAGES[field]];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
