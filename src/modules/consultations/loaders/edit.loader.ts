import "server-only";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { ConsultationNotFoundError, ConsultationValidationError, isConsultationError } from "../errors";
import { getConsultationById } from "../service/consultation.service";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";
import type { ConsultationDetail } from "../types";
import { FormScope, QueueStatus } from "@/generated/prisma/enums";
import { loadRecordFields, loadRecordForm, type RecordFieldsData, type RenderedFormData } from "@/modules/forms/service/form-render";

export type EditLoadResult =
  | {
      kind: "ok";
      /** Always a DRAFT. */
      consultation: ConsultationDetail;
      /** Null when the header can't be shown; the form still renders. Inactive patients' drafts stay editable. */
      patient: PatientClinicalHeader | null;
      /** Dynamic expediente: the form the draft was started with (it keeps it) and its stored values. */
      form?: RenderedFormData | null;
      fields?: RecordFieldsData;
      /**
       * The visit the draft belongs to, when the user can finish it or put it back in the queue now
       * (in consultation, and attended by the user or with queue:supervise, as the queue checks).
       */
      visit?: { entryId: string } | null;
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
  const form = await loadRecordForm(FormScope.CONSULTATION, consultation.formVersionId);
  const fields = await loadRecordFields(FormScope.CONSULTATION, consultation.fieldValues, consultation.formVersionId, form?.definition);
  const entry = consultation.visit?.queueEntry;
  const attendsIt = entry?.attendingById === user.id || can(user, "queue:supervise");
  const visit = entry && entry.status === QueueStatus.IN_CONSULTATION && attendsIt && can(user, "queue:manage") ? { entryId: entry.id } : null;
  return { kind: "ok", consultation, patient, form, fields, visit };
}
