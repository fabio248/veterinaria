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
      patientId: string;
      /** Null when the header can't be shown (no patients:read); the history still renders. */
      patient: PatientClinicalHeader | null;
      page: ConsultationPage;
      filter: HistoryFilterValue;
      /** The cursor of the page shown (absent on the first page). */
      cursor: string | undefined;
      /** Known active patient and a user who can write consultations. */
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

/** The patient header, or null when the user can't read patient data. Other failures propagate. */
async function optionalHeader(user: SessionUser, patientId: string): Promise<PatientClinicalHeader | null> {
  try {
    return await getPatientClinicalHeader(user, patientId);
  } catch (error) {
    if (error instanceof ForbiddenError) return null;
    throw error;
  }
}

/**
 * Data of the history screen. `user` comes from requirePagePermission on the
 * server; both services re-check their own permission (consultations:read for
 * the history, patients:read for the header). The header is secondary, as on
 * the detail and edit screens: without patients:read the history still
 * renders, without it. Only the history DTO (previews, never full SOAP) is
 * returned.
 *
 * Known failures become a `kind` the page renders; unexpected ones are logged
 * by class name / Prisma code only.
 */
export async function loadPatientHistory(user: SessionUser, patientId: string, searchParams: RawSearchParams): Promise<HistoryLoadResult> {
  const filter = parseHistoryFilter(single(searchParams.estado));
  const cursor = single(searchParams.cursor) || undefined;

  try {
    const [patient, page] = await Promise.all([
      optionalHeader(user, patientId),
      listPatientConsultations(user, { patientId, status: filter.status, cursor }),
    ]);
    return {
      kind: "ok",
      patientId,
      patient,
      page,
      filter: filter.value,
      cursor,
      // Creating needs the header too (the new-consultation screen reads it), so no header -> no offer.
      canCreate: patient?.active === true && can(user, CONSULTATION_PERMISSIONS.write),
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
