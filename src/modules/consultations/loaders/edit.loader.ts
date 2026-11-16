import "server-only";
import { ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { ConsultationNotFoundError, ConsultationValidationError, isConsultationError } from "../errors";
import { getConsultationById } from "../service/consultation.service";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";
import type { ConsultationDetail } from "../types";

export type EditLoadResult =
  | {
      kind: "ok";
      /** Always a DRAFT. */
      consultation: ConsultationDetail;
      /** Null when the header can't be shown; the form still renders. Inactive patients' drafts stay editable. */
      patient: PatientClinicalHeader | null;
    }
  /** Read-only: the page sends the user to the detail instead of a form. */
  | { kind: "closed"; consultationId: string }
  | { kind: "forbidden" }
  /** Missing, deactivated (reads exclude them) or malformed id. */
  | { kind: "not-found" }
  | { kind: "unexpected" };

/**
 * Data of the edit screen. `user` comes from requirePagePermission
 * (consultations:write); reading the consultation also needs
 * consultations:read, checked by the service. Only DRAFTs get a form; the
 * update action re-checks status and version on every save.
 */
export async function loadConsultationEdit(user: SessionUser, consultationId: string): Promise<EditLoadResult> {
  let consultation: ConsultationDetail;
  try {
    consultation = await getConsultationById(user, consultationId);
  } catch (error) {
    if (error instanceof ForbiddenError) return { kind: "forbidden" };
    if (error instanceof ConsultationNotFoundError || error instanceof ConsultationValidationError) return { kind: "not-found" };
    console.error("[consultations] unexpected error loading edit", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
  if (consultation.status === "CLOSED") return { kind: "closed", consultationId: consultation.id };

  let patient: PatientClinicalHeader | null = null;
  try {
    patient = await getPatientClinicalHeader(user, consultation.patientId);
  } catch (error) {
    if (!(error instanceof ForbiddenError) && !isConsultationError(error)) {
      console.error("[consultations] unexpected error loading patient header", describeUnexpectedError(error));
    }
  }
  return { kind: "ok", consultation, patient };
}
