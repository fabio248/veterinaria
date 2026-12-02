/**
 * The closing rule as field errors. Pure and free of zod, so the forms can run
 * the same check as the server without pulling the validation library into the
 * client bundle. `schema/consultation.schema.ts` re-exports it. Which fields are
 * required depends on the consultation's motivos (reason-rules.ts).
 */
import type { VisitReason } from "@/generated/prisma/enums";
import type { ConsultationFieldErrors } from "./errors";
import { RULE_FIELDS, requiredFields, type RuleField } from "./reason-rules";
import type { ConsultationChanges } from "./schema/consultation.schema";

const CLOSING_MESSAGES: Record<RuleField, string> = {
  chiefComplaint: "Escribe el motivo de consulta para cerrarla.",
  diagnosis: "Escribe el diagnóstico para cerrar la consulta (puede ser provisional).",
  plan: "Escribe el plan para cerrar la consulta (puede ser provisional).",
  vaccines: "Escribe las vacunas aplicadas para cerrar la consulta.",
  antiparasitic: "Escribe el antiparasitario aplicado (producto, dosis y vía) para cerrar la consulta.",
  weightKg: "Registra el peso para cerrar la consulta.",
  temperatureC: "Registra la temperatura para cerrar una consulta prequirúrgica.",
  heartRateBpm: "Registra la frecuencia cardiaca para cerrar una consulta prequirúrgica.",
  respiratoryRateRpm: "Registra la frecuencia respiratoria para cerrar una consulta prequirúrgica.",
};

/** What the rule reads: the motivos and every field a motivo can require. */
export type ClosingSnapshot = { reasons: readonly VisitReason[] } & Record<RuleField, string | number | null>;

export const EMPTY_CLOSING_SNAPSHOT: ClosingSnapshot = {
  reasons: [],
  ...(Object.fromEntries(RULE_FIELDS.map((field) => [field, null])) as Record<RuleField, null>),
};

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

/**
 * Field errors for closing, on the merged state: a field sent in `changes`
 * (including null) replaces the stored one; an absent field keeps it. The
 * motivos are merged the same way. Returns null when the consultation can close.
 */
export function closingFieldErrors(stored: ClosingSnapshot, changes: Partial<ConsultationChanges>): ConsultationFieldErrors | null {
  const sent = changes as Partial<Record<RuleField | "reasons", unknown>>;
  const reasons = ((sent.reasons !== undefined ? sent.reasons : stored.reasons) ?? []) as readonly VisitReason[];
  const errors: ConsultationFieldErrors = {};
  for (const field of requiredFields(reasons)) {
    const value = sent[field] !== undefined ? sent[field] : stored[field];
    if (isBlank(value)) errors[field] = [CLOSING_MESSAGES[field]];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
