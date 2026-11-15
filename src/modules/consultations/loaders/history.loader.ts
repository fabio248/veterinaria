import "server-only";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { CONSULTATION_PERMISSIONS } from "../constants";
import { ConsultationPatientNotFoundError, ConsultationValidationError } from "../errors";
import { listPatientConsultations } from "../service/consultation.service";
import { getPatientClinicalHeader, type PatientClinicalHeader } from "../service/patient-header.service";
import type { ConsultationPage } from "../types";
import { parseHistoryFilter, type HistoryFilterValue } from "../ui/format";

export type HistoryLoadResult =
  | {
      kind: "ok";
      patient: PatientClinicalHeader;
      page: ConsultationPage;
      filter: HistoryFilterValue;
      /** The cursor of the page shown (absent on the first page). */
      cursor: string | undefined;
      /** Active patient and a user who can write consultations. */
      canCreate: boolean;
    }
  | { kind: "forbidden" }
  | { kind: "patient-not-found" }
  | { kind: "invalid-cursor"; patientId: string; filter: HistoryFilterValue }
  | { kind: "unexpected" };

type RawSearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Data of the history screen. `user` comes from requirePagePermission on the
 * server; both services re-check their own permission (consultations:read for
 * the history, patients:read for the header). Only the history DTO
 * (previews, never full SOAP) is returned.
 *
 * Known failures become a `kind` the page renders; unexpected ones are logged
 * by class name / Prisma code only.
 */
export async function loadPatientHistory(user: SessionUser, patientId: string, searchParams: RawSearchParams): Promise<HistoryLoadResult> {
  const filter = parseHistoryFilter(single(searchParams.estado));
  const cursor = single(searchParams.cursor) || undefined;

  try {
    const [patient, page] = await Promise.all([
      getPatientClinicalHeader(user, patientId),
      listPatientConsultations(user, { patientId, status: filter.status, cursor }),
    ]);
    return {
      kind: "ok",
      patient,
      page,
      filter: filter.value,
      cursor,
      canCreate: patient.active && can(user, CONSULTATION_PERMISSIONS.write),
    };
  } catch (error) {
    if (error instanceof ForbiddenError) return { kind: "forbidden" };
    if (error instanceof ConsultationPatientNotFoundError) return { kind: "patient-not-found" };
    if (error instanceof ConsultationValidationError) {
      // A malformed patient id reads as "doesn't exist"; a bad cursor gets its own way back.
      return error.fieldErrors.cursor ? { kind: "invalid-cursor", patientId, filter: filter.value } : { kind: "patient-not-found" };
    }
    console.error("[consultations] unexpected error loading history", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
}
