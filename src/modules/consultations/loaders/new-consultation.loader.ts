import "server-only";
import { ForbiddenError } from "@/lib/auth/authorize";
import type { VisitReason } from "@/generated/prisma/enums";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { ConsultationPatientNotFoundError, ConsultationValidationError } from "../errors";
import { consultationRepository } from "../repository/consultation.repository";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";
import { FormScope } from "@/generated/prisma/enums";
import { loadCurrentForm, type RenderedFormData } from "@/modules/forms/service/form-render";

export type NewConsultationLoadResult =
  /**
   * `reasons`: the motivos of the attendance in progress, to prefill the form (empty when none).
   * `form`: the dynamic expediente's current «Consulta» form; null when it couldn't be loaded.
   */
  | { kind: "ok"; patient: PatientClinicalHeader; reasons: VisitReason[]; form?: RenderedFormData | null }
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
    if (!patient.active) return { kind: "inactive", patient };
    // Arrival data (patients:read, already checked by the header), never clinical content.
    const [reasons, form] = await Promise.all([consultationRepository.findOpenVisitReasons(patient.id), loadCurrentForm(FormScope.CONSULTATION)]);
    return { kind: "ok", patient, reasons, form };
  } catch (error) {
    if (error instanceof ForbiddenError) return { kind: "forbidden" };
    if (error instanceof ConsultationPatientNotFoundError || error instanceof ConsultationValidationError) {
      return { kind: "patient-not-found" };
    }
    console.error("[consultations] unexpected error loading new consultation", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
}
