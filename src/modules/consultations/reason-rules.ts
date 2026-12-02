/**
 * What each motivo needs: the fields required to close the consultation and the
 * form sections shown open. Sections a motivo doesn't list are still there,
 * collapsed, so an unusual case can be recorded without leaving the form.
 *
 * The single source of truth for the closing rule: the server checks it on close
 * (closing.ts) and the form reads it to label fields and order sections. Pure and
 * free of server code, so both sides import it. Changing a rule is a code change,
 * reviewed and tested like any other; it isn't data in the database.
 *
 * Built from the clinic's own records (Google Form, 181 visits): preventive visits
 * almost never had a real diagnosis («Plan profiláctico»), but always a weight and
 * the product applied; consultations had diagnosis and treatment.
 */
import { VisitReason } from "@/generated/prisma/enums";

/** Fields a rule can require. */
export const RULE_FIELDS = [
  "chiefComplaint",
  "diagnosis",
  "plan",
  "vaccines",
  "antiparasitic",
  "weightKg",
  "temperatureC",
  "heartRateBpm",
  "respiratoryRateRpm",
] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

/** Form sections, in display order. */
export const FORM_SECTIONS = ["vaccines", "antiparasitic", "soap", "followUp", "vitals", "physicalExam"] as const;
export type FormSection = (typeof FORM_SECTIONS)[number];

export type ReasonRule = { required: readonly RuleField[]; sections: readonly FormSection[] };

const CLINICAL: ReasonRule = {
  required: ["chiefComplaint", "diagnosis", "plan"],
  sections: ["soap", "followUp", "vitals", "physicalExam"],
};

export const REASON_RULES: Record<VisitReason, ReasonRule> = {
  [VisitReason.CONSULTATION]: CLINICAL,
  [VisitReason.EMERGENCY]: CLINICAL,
  [VisitReason.FOLLOW_UP]: CLINICAL,
  [VisitReason.SURGERY]: CLINICAL,
  [VisitReason.PRE_SURGICAL]: {
    required: [...CLINICAL.required, "weightKg", "temperatureC", "heartRateBpm", "respiratoryRateRpm"],
    sections: CLINICAL.sections,
  },
  [VisitReason.VACCINATION]: { required: ["vaccines", "weightKg"], sections: ["vaccines", "followUp", "vitals"] },
  [VisitReason.DEWORMING]: { required: ["antiparasitic", "weightKg"], sections: ["antiparasitic", "followUp", "vitals"] },
};

/** Without motivos (consultations from before they were recorded) the consultation rule applies. */
export const DEFAULT_REASONS: readonly VisitReason[] = [VisitReason.CONSULTATION];

/** Chip order in the form: the arrival's order (most frequent first). */
export const REASON_OPTIONS: readonly VisitReason[] = [
  VisitReason.CONSULTATION,
  VisitReason.VACCINATION,
  VisitReason.DEWORMING,
  VisitReason.PRE_SURGICAL,
  VisitReason.FOLLOW_UP,
  VisitReason.SURGERY,
  VisitReason.EMERGENCY,
];

function rulesFor(reasons: readonly VisitReason[]): ReasonRule[] {
  return (reasons.length > 0 ? reasons : DEFAULT_REASONS).map((reason) => REASON_RULES[reason]);
}

/** Fields required to close with these motivos: the union of each motivo's (a vaccine + consult visit needs both). */
export function requiredFields(reasons: readonly VisitReason[]): ReadonlySet<RuleField> {
  return new Set(rulesFor(reasons).flatMap((rule) => rule.required));
}

/** Sections shown open with these motivos (the union); the rest are collapsed. */
export function openSections(reasons: readonly VisitReason[]): ReadonlySet<FormSection> {
  return new Set(rulesFor(reasons).flatMap((rule) => rule.sections));
}
