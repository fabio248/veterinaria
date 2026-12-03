import "server-only";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { CONSULTATION_PERMISSIONS } from "../constants";
import { ConsultationNotFoundError, ConsultationValidationError, isConsultationError } from "../errors";
import { getConsultationById } from "../service/consultation.service";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";
import type { ConsultationDetail } from "../types";
import { FormScope } from "@/generated/prisma/enums";
import { loadRecordFields, type RecordFieldsData } from "@/modules/forms/service/form-render";

export type DetailLoadResult =
  | {
      kind: "ok";
      consultation: ConsultationDetail;
      /** Null when the header can't be shown (e.g. no patients:read); the detail still renders. */
      patient: PatientClinicalHeader | null;
      /** A DRAFT and a user with consultations:write: offer the edit screen (cosmetic; the page and action re-check). */
      canEdit: boolean;
      /** Configurable fields, read with the form version they were captured with. */
      fields?: RecordFieldsData;
    }
  | { kind: "forbidden" }
  /**
   * Missing, deactivated or malformed id. The read service deliberately
   * returns NOT_FOUND for deactivated consultations too (reads exclude them),
   * so this screen can't tell those cases apart.
   */
  | { kind: "not-found" }
  | { kind: "unexpected" };

/**
 * Data of the detail screen. `user` comes from requirePagePermission; the
 * service re-checks consultations:read. The patient header is secondary: if
 * it fails, the consultation is still shown without it.
 */
export async function loadConsultationDetail(user: SessionUser, consultationId: string): Promise<DetailLoadResult> {
  let consultation: ConsultationDetail;
  try {
    consultation = await getConsultationById(user, consultationId);
  } catch (error) {
    if (error instanceof ForbiddenError) return { kind: "forbidden" };
    if (error instanceof ConsultationNotFoundError || error instanceof ConsultationValidationError) return { kind: "not-found" };
    console.error("[consultations] unexpected error loading detail", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }

  let patient: PatientClinicalHeader | null = null;
  try {
    patient = await getPatientClinicalHeader(user, consultation.patientId);
  } catch (error) {
    if (!(error instanceof ForbiddenError) && !isConsultationError(error)) {
      console.error("[consultations] unexpected error loading patient header", describeUnexpectedError(error));
    }
  }
  const canEdit = consultation.status === "DRAFT" && can(user, CONSULTATION_PERMISSIONS.write);
  const fields = await loadRecordFields(FormScope.CONSULTATION, consultation.fieldValues, consultation.formVersionId);
  return { kind: "ok", consultation, patient, canEdit, fields };
}
