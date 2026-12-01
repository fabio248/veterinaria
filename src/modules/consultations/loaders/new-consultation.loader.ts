import "server-only";
import { ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { ConsultationPatientNotFoundError, ConsultationValidationError } from "../errors";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";

export type NewConsultationLoadResult =
  | { kind: "ok"; patient: PatientClinicalHeader }
  /** The patient exists but is deactivated: no usable form. */
  | { kind: "inactive"; patient: PatientClinicalHeader }
  | { kind: "forbidden" }
  | { kind: "patient-not-found" }
  | { kind: "unexpected" };

/**
 * Data of the new-consultation screen: only the patient header (no clinical
 * reads). `user` comes from requirePagePermission(consultations:write); the
 * header service checks patients:read. The create action re-checks the
 * permission and the patient's state on submit, so this is never the only guard.
 */
export async function loadNewConsultation(user: SessionUser, patientId: string): Promise<NewConsultationLoadResult> {
  try {
    const patient = await getPatientClinicalHeader(user, patientId);
    return patient.active ? { kind: "ok", patient } : { kind: "inactive", patient };
  } catch (error) {
    if (error instanceof ForbiddenError) return { kind: "forbidden" };
    if (error instanceof ConsultationPatientNotFoundError || error instanceof ConsultationValidationError) {
      return { kind: "patient-not-found" };
    }
    console.error("[consultations] unexpected error loading new consultation", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
}
