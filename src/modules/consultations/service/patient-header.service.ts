import "server-only";
import type { PatientSpecies } from "@/generated/prisma/enums";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { PATIENT_HEADER_PERMISSION } from "../constants";
import { ConsultationPatientNotFoundError } from "../errors";
import { patientHeaderRepository } from "../repository/patient-header.repository";
import { parseConsultationInput, patientIdSchema } from "../schema/consultation.schema";

/** What the clinical screens show about the patient. No clinical data. */
export type PatientClinicalHeader = {
  id: string;
  name: string;
  species: PatientSpecies;
  breed: string | null;
  /** False when the patient was deactivated: history readable, no new consultations. */
  active: boolean;
};

/**
 * The header of a patient, active or deactivated.
 *
 * Permission: PATIENT_HEADER_PERMISSION (general patient data). Pages that
 * show clinical content also check CONSULTATION_PERMISSIONS.read; this
 * function alone never authorizes clinical reads. `actor` must come from the
 * server-side session (requirePagePermission / requirePermission).
 *
 * Errors: ForbiddenError (before validating or querying), INVALID_INPUT for a
 * malformed id, PATIENT_NOT_FOUND. Unexpected errors propagate unchanged.
 */
export async function getPatientClinicalHeader(actor: SessionUser, patientId: unknown): Promise<PatientClinicalHeader> {
  if (!can(actor, PATIENT_HEADER_PERMISSION)) throw new ForbiddenError(PATIENT_HEADER_PERMISSION);
  const id = parseConsultationInput(patientIdSchema, patientId);

  const row = await patientHeaderRepository.findById(id);
  if (!row) throw new ConsultationPatientNotFoundError(id);
  return { id: row.id, name: row.name, species: row.species, breed: row.breed, active: row.deletedAt === null };
}
