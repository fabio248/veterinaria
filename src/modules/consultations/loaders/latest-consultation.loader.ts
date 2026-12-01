import "server-only";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { describeUnexpectedError } from "../actions/action-result";
import { CONSULTATION_PERMISSIONS } from "../constants";
import { isConsultationError } from "../errors";
import { listPatientConsultations } from "../service/consultation.service";
import type { ConsultationSummary } from "../types";

export type LatestConsultationResult =
  /** `latest` is null when the patient has no consultations yet. */
  | { kind: "ok"; latest: ConsultationSummary | null }
  /** The read failed; the expediente still renders, with a short notice instead of the card's data. */
  | { kind: "unavailable" };

/**
 * The patient's most recent consultation for the expediente's «Última
 * consulta» card, through the history read path (same summary DTO: date,
 * status, vet and the short previews; never full SOAP or vitals).
 *
 * Returns null without querying anything when the user lacks
 * CONSULTATION_PERMISSIONS.read: `patients:read` alone never shows clinical
 * data. The service re-checks the permission.
 */
export async function loadLatestConsultation(user: SessionUser, patientId: string): Promise<LatestConsultationResult | null> {
  if (!can(user, CONSULTATION_PERMISSIONS.read)) return null;
  try {
    const page = await listPatientConsultations(user, { patientId, limit: 1 });
    return { kind: "ok", latest: page.entries[0] ?? null };
  } catch (error) {
    if (!(error instanceof ForbiddenError) && !isConsultationError(error)) {
      console.error("[consultations] unexpected error loading the latest consultation", describeUnexpectedError(error));
    }
    return { kind: "unavailable" };
  }
}
