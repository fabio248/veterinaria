import { FormScope } from "@/generated/prisma/enums";

/** URL segment (Spanish, user-facing) of each form in /administracion/formularios/… */
export const FORM_SLUG = { CONSULTATION: "consulta", PATIENT: "paciente" } as const satisfies Record<FormScope, string>;
export type FormSlug = (typeof FORM_SLUG)[FormScope];

export function scopeFromSlug(slug: string): FormScope | null {
  const entry = Object.entries(FORM_SLUG).find(([, value]) => value === slug);
  return entry ? (entry[0] as FormScope) : null;
}

/** Labels of the fixed (core) fields, shown as a locked card in the builder. */
export const CORE_FIELD_LABELS: Record<FormScope, string[]> = {
  CONSULTATION: [
    "fecha de atención",
    "motivo de la visita",
    "motivo de consulta",
    "S — anamnesis",
    "O — hallazgos",
    "A — diagnóstico presuntivo",
    "P — plan / tratamiento",
    "signos vitales (peso, temperatura, Fr. C., Fr. R., T.LL.C.)",
    "examen físico por sistemas",
  ],
  PATIENT: ["nº de expediente", "nombre", "especie", "sexo", "raza", "fecha de nacimiento", "peso", "propietario"],
};
