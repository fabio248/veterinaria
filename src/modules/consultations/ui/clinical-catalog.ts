/**
 * UI catalogs of the consultation form. Labels and presentation only: the
 * rules (types, sizes, which fields close a consultation) stay in the schema
 * and constants. Pure module, safe for client components.
 */
import type { ConsultationTextField, ConsultationVitalField, PhysicalExamStatus } from "../constants";
import { CONSULTATION_LIMITS, PHYSICAL_EXAM_STATUS } from "../constants";

/**
 * Body systems of the physical exam (design brief §3.3), in exam order. Keys
 * match the schema's system key format (lowercase, digits, underscore). The
 * schema accepts other keys too; systems stored under keys not listed here
 * are kept untouched by the form (see form-model.ts).
 */
export const PHYSICAL_EXAM_SYSTEMS = [
  { key: "piel_y_anexos", label: "Piel y anexos" },
  { key: "ojos", label: "Ojos" },
  { key: "oidos", label: "Oídos" },
  { key: "cavidad_oral_y_dientes", label: "Cavidad oral y dientes" },
  { key: "linfonodos", label: "Linfonodos" },
  { key: "cardiovascular", label: "Cardiovascular" },
  { key: "respiratorio", label: "Respiratorio" },
  { key: "digestivo_abdomen", label: "Digestivo / Abdomen" },
  { key: "urogenital", label: "Urogenital" },
  { key: "musculoesqueletico", label: "Musculoesquelético" },
  { key: "nervioso", label: "Nervioso" },
] as const;

export type PhysicalExamSystemKey = (typeof PHYSICAL_EXAM_SYSTEMS)[number]["key"];

/**
 * States whose observations are kept: "Anormal" (the finding) and "No
 * evaluado" (why it wasn't evaluated). "Normal" needs none; "sin registrar"
 * means the system isn't in the exam at all.
 */
export const STATUSES_WITH_NOTES: ReadonlySet<PhysicalExamStatus> = new Set([
  PHYSICAL_EXAM_STATUS.ABNORMAL,
  PHYSICAL_EXAM_STATUS.NOT_EVALUATED,
]);

/** Labels of the exam states. Lives here (not in the client component) so server components can use it. */
export const PHYSICAL_EXAM_STATUS_LABELS: Record<PhysicalExamStatus, string> = {
  [PHYSICAL_EXAM_STATUS.NORMAL]: "Normal",
  [PHYSICAL_EXAM_STATUS.ABNORMAL]: "Anormal",
  [PHYSICAL_EXAM_STATUS.NOT_EVALUATED]: "No evaluado",
};

export function statusAdmitsNotes(status: PhysicalExamStatus | null): boolean {
  return status !== null && STATUSES_WITH_NOTES.has(status);
}

export const NOTES_LABEL_BY_STATUS: Partial<Record<PhysicalExamStatus, string>> = {
  [PHYSICAL_EXAM_STATUS.ABNORMAL]: "Hallazgos",
  [PHYSICAL_EXAM_STATUS.NOT_EVALUATED]: "Motivo por el que no se evaluó",
};

/** SOAP fields in form order, with the schema's size limits. */
export const SOAP_FIELDS: readonly {
  key: ConsultationTextField;
  label: string;
  hint?: string;
  multiline: boolean;
  maxLength: number;
}[] = [
  { key: "chiefComplaint", label: "Motivo de consulta", hint: "Lo que refiere el propietario, en pocas palabras.", multiline: false, maxLength: CONSULTATION_LIMITS.shortText },
  { key: "subjective", label: "S — Anamnesis", hint: "Historia referida por el propietario.", multiline: true, maxLength: CONSULTATION_LIMITS.longText },
  { key: "objective", label: "O — Hallazgos objetivos", hint: "Hallazgos generales del examen.", multiline: true, maxLength: CONSULTATION_LIMITS.longText },
  { key: "diagnosis", label: "A — Diagnóstico", hint: "Puede ser presuntivo o provisional.", multiline: true, maxLength: CONSULTATION_LIMITS.longText },
  { key: "plan", label: "P — Plan", hint: "Tratamiento e indicaciones. Puede ser provisional.", multiline: true, maxLength: CONSULTATION_LIMITS.longText },
];

/** Vital signs, all optional. Units are presentation; no clinical ranges. */
export const VITAL_SIGN_FIELDS: readonly {
  key: ConsultationVitalField;
  label: string;
  unit: string;
  unitName: string;
  integer: boolean;
}[] = [
  { key: "weightKg", label: "Peso", unit: "kg", unitName: "kilogramos", integer: false },
  { key: "temperatureC", label: "Temperatura", unit: "°C", unitName: "grados Celsius", integer: false },
  { key: "heartRateBpm", label: "Fr. C. (frecuencia cardiaca)", unit: "lpm", unitName: "latidos por minuto", integer: true },
  { key: "respiratoryRateRpm", label: "Fr. R. (frecuencia respiratoria)", unit: "rpm", unitName: "respiraciones por minuto", integer: true },
  { key: "capillaryRefillSec", label: "T.LL.C. (llenado capilar)", unit: "s", unitName: "segundos", integer: false },
];

/** Preventive applications: free text, as the vets already write them. */
export const PREVENTIVE_FIELDS = {
  vaccines: {
    title: "Vacunas aplicadas",
    label: "Vacunas aplicadas",
    hint: "Nombre de cada vacuna y su lote, por ejemplo: Quíntuple (lote A123), Antirrábica.",
  },
  antiparasitic: {
    title: "Antiparasitario aplicado",
    label: "Antiparasitario aplicado",
    hint: "Producto, dosis y vía, por ejemplo: Pirantel 1 tableta vía oral.",
  },
} as const;

export const FOLLOW_UP_LABEL = "Próximo control o próxima dosis";

/** Label of every field a closing rule can require, as the form shows it. */
export const RULE_FIELD_LABELS: Record<string, string> = Object.fromEntries([
  ...SOAP_FIELDS.map((field) => [field.key, field.label]),
  ...VITAL_SIGN_FIELDS.map((field) => [field.key, field.label]),
  ["vaccines", PREVENTIVE_FIELDS.vaccines.label],
  ["antiparasitic", PREVENTIVE_FIELDS.antiparasitic.label],
]);
