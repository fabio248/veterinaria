/** Synthetic report data for tests and previews. Demo-like values only, no real people. */
import type { FormDefinitionV1 } from "@/modules/forms/definition/schema";
import { consultationDetail } from "@/modules/consultations/ui/test-fixtures";
import type { AuditLogReport } from "./documents/AuditLogPdf";
import type { DailyQueueReport } from "./documents/DailyQueuePdf";
import type { PatientRecordReport } from "./documents/PatientRecordPdf";
import { toConsultationView } from "./view/consultation-view";
import { toPatientView, toProfileView } from "./view/patient-view";

export const FIXTURE_META = { generatedAt: "3 de diciembre de 2026, 10:15 a. m.", generatedBy: "Médico Dev" };

export const PATIENT_FORM: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [
    {
      key: "datos",
      title: "Datos del paciente",
      fields: [
        { key: "alergias", type: "long_text", label: "Alergias", required: false },
        { key: "color", type: "short_text", label: "Color", required: false },
      ],
    },
    {
      key: "manejo",
      title: "Comportamiento y manejo",
      fields: [
        {
          key: "comportamiento",
          type: "multiselect",
          label: "Comportamiento / manejo",
          required: false,
          options: [
            { key: "nervioso", label: "Nervioso" },
            { key: "no_alimentar", label: "No alimentar" },
          ],
        },
        { key: "requiere_bozal", type: "boolean", label: "Requiere bozal", required: false },
      ],
    },
  ],
} as unknown as FormDefinitionV1;

export const CONSULTATION_FORM: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [
    {
      key: "resultado",
      title: "Resultado",
      fields: [{ key: "pulso_femoral", type: "number", label: "Pulso femoral", unit: "lpm", required: false }],
    },
  ],
} as unknown as FormDefinitionV1;

export const FIXTURE_PATIENT = {
  name: "Max",
  fileNumber: "2026-0012",
  species: "DOG" as const,
  speciesOther: null,
  breed: "Labrador",
  sex: "MALE" as const,
  birthDate: new Date("2023-05-10T00:00:00.000Z"),
  birthDateEstimated: false,
  owner: { firstNames: "Ana María", lastNames: "Pérez", phone: "71234567" },
};

/** A closed consultation with every block filled, plus configurable answers. */
export function fullConsultation(index = 0, overrides: Parameters<typeof consultationDetail>[0] = {}) {
  const attendedAt = new Date(Date.UTC(2026, 10, 30 - index, 15, 0));
  return toConsultationView(
    consultationDetail({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      status: index === 0 ? "DRAFT" : "CLOSED",
      attendedAt,
      closedAt: index === 0 ? null : new Date(attendedAt.getTime() + 40 * 60_000),
      reasons: ["CONSULTATION", "VACCINATION"],
      chiefComplaint: "Cojera del miembro posterior derecho → desde ayer 🐾",
      subjective: "El propietario refiere que desde ayer no apoya la pata. Come bien.\nSin vómitos ni diarrea.",
      objective: "Dolor a la palpación de la rodilla derecha.",
      diagnosis: "Esguince leve (presuntivo).",
      plan: "Meloxicam 0.1 mg/kg cada 24 h por 5 días. Reposo. Control en 7 días.",
      vaccines: "Quíntuple (lote A123)",
      antiparasitic: null,
      followUpDate: new Date("2026-12-07T00:00:00.000Z"),
      respiratoryRateRpm: 24,
      capillaryRefillSec: 2,
      mucousMembranes: "PINK",
      dehydration: "UNDER_5",
      physicalExam: {
        piel_y_anexos: { status: "normal" },
        musculoesqueletico: { status: "abnormal", notes: "Dolor en rodilla derecha, sin crepitación." },
        ojos: { status: "not_evaluated", notes: "Paciente nervioso." },
      },
      fieldValues: { pulso_femoral: 96 },
      formVersionId: "v-consulta-2",
      veterinarian: { id: "vet", name: "Médico Dev" },
      ...overrides,
    }),
    { definition: CONSULTATION_FORM, values: { pulso_femoral: 96 }, retired: new Map() },
  );
}

export function patientRecordReport(consultations = 3): PatientRecordReport {
  return {
    meta: FIXTURE_META,
    patient: toPatientView(FIXTURE_PATIENT, "2026-12-03"),
    profile: toProfileView({
      definition: PATIENT_FORM,
      values: { alergias: "Penicilina", comportamiento: ["nervioso"], requiere_bozal: true, color_antiguo: "Café" },
      retired: new Map([["color_antiguo", { key: "color_antiguo", type: "short_text", label: "Color (anterior)", required: false } as never]]),
    }),
    history: { kind: "ok", consultations: Array.from({ length: consultations }, (_, index) => fullConsultation(index)), capped: false },
  };
}

export function auditLogReport(rows = 3): AuditLogReport {
  return {
    meta: { ...FIXTURE_META, generatedBy: "Admin Dev" },
    filters: [{ label: "Registro", value: "Consulta clínica" }],
    sort: "Fecha, más recientes primero",
    capped: false,
    rows: Array.from({ length: rows }, (_, index) => ({
      id: `row-${index}`,
      when: "30 nov 2026, 9:40:12 a. m.",
      actor: index === 2 ? null : "Médico Dev",
      action: index === 0 ? "Edición" : "Creación",
      record: "Consulta clínica · Max 9b2d7e10",
      changes:
        index === 2
          ? []
          : [
              { field: "diagnosis", label: "Diagnóstico", before: "—", after: "—" },
              { field: "fieldValues.pulso_femoral", label: "Pulso femoral (formulario)", before: "—", after: "96 lpm" },
            ],
      ip: index === 0 ? "127.0.0.1" : null,
    })),
  };
}

export function dailyQueueReport(): DailyQueueReport {
  const row = (turn: number, emergency = false) => ({
    turn: String(turn),
    arrived: "8:15 a. m.",
    patient: "Max",
    patientLine: "Canino · N.º 2026-0012",
    owner: "Ana María Pérez",
    ownerLine: "7123-4567",
    reasons: "Consulta, Vacunas",
    emergency,
    attendedBy: turn % 2 ? "Médico Dev" : null,
  });
  return {
    meta: FIXTURE_META,
    day: "jueves, 3 de diciembre de 2026",
    summary: [
      { label: "Turnos del día", value: "3" },
      { label: "Atendidos", value: "2" },
      { label: "En espera", value: "1" },
    ],
    groups: [
      { title: "Atendidos", rows: [row(1), row(2, true)] },
      { title: "En espera", rows: [row(3)] },
      { title: "No se presentaron", rows: [] },
    ],
  };
}
