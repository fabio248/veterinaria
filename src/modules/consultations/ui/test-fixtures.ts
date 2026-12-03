/** Synthetic consultation details for form tests. No real data. */
import type { ConsultationDetail } from "../types";

export const FIXTURE_PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
export const FIXTURE_CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

export function consultationDetail(overrides: Partial<ConsultationDetail> = {}): ConsultationDetail {
  return {
    id: FIXTURE_CONSULTATION,
    patientId: FIXTURE_PATIENT,
    status: "DRAFT",
    version: 3,
    attendedAt: new Date("2026-11-15T15:00:00.000Z"),
    closedAt: null,
    createdAt: new Date("2026-11-15T15:00:00.000Z"),
    updatedAt: new Date("2026-11-15T15:10:00.000Z"),
    chiefComplaint: "Cojera",
    subjective: "Desde ayer",
    objective: null,
    diagnosis: null,
    plan: null,
    reasons: [],
    vaccines: null,
    antiparasitic: null,
    followUpDate: null,
    weightKg: 4.2,
    temperatureC: 38.5,
    heartRateBpm: 120,
    respiratoryRateRpm: null,
    capillaryRefillSec: null,
    mucousMembranes: null,
    dehydration: null,
    clinicalDataVersion: 1,
    physicalExam: null,
    extraData: null,
    fieldValues: null,
    formVersionId: null,
    visitId: null,
    visit: null,
    veterinarian: { id: "vet-a", name: "Dra. A" },
    ...overrides,
  };
}
