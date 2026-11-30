"use server";

/**
 * Server actions of the clinical screens: the only way the UI writes
 * consultations. Each action is an untrusted entry point (anyone can POST to
 * it), so each one, in order:
 *   1. gets the actor from the server-side session and checks the permission
 *      (requirePermission: no session -> login redirect, rethrown);
 *   2. normalizes typed vital signs (text -> number, "38,5" -> 38.5);
 *   3. calls the clinical service, which re-checks the permission, validates
 *      with the strict schemas (unknown keys such as actorId, veterinarianId,
 *      createdById or updatedById are rejected) and writes through the
 *      audited helpers with expectedVersion;
 *   4. returns a ConsultationActionResult: a minimal receipt, or a safe
 *      failure. Unexpected errors are logged by class name / Prisma code only
 *      and returned as a generic message.
 *
 * Input is a plain object from a controlled form (not FormData), so the
 * schema's semantics apply as is: absent = keep, null = clear.
 * Nothing here writes with Prisma directly or logs submitted values.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requirePermission } from "@/lib/auth/authorize";
import { CONSULTATION_PERMISSIONS } from "../constants";
import { normalizeVitalSigns } from "../input/normalize-vitals";
import { CONSULTATION_ROUTES } from "../routes";
import type { VisitReason } from "@/generated/prisma/enums";
import { ROUTES } from "@/lib/routes";
import {
  closeConsultation,
  createConsultationDraft,
  getConsultationById,
  updateConsultationDraft,
  updateVisitReasons,
} from "../service/consultation.service";
import type { ConsultationDetail } from "../types";
import {
  describeUnexpectedError,
  toActionFailure,
  unexpectedFailure,
  type ConsultationActionResult,
  type ConsultationReadResult,
  type ConsultationWriteReceipt,
} from "./action-result";

type Operation = "create" | "update" | "close";

function receipt(consultation: ConsultationDetail): ConsultationWriteReceipt {
  return {
    id: consultation.id,
    patientId: consultation.patientId,
    status: consultation.status,
    version: consultation.version,
    savedAt: consultation.updatedAt.toISOString(),
  };
}

/**
 * Marks the screens that show this consultation as stale. Runs after the
 * write committed and outside its error handling, so a failure here never
 * turns into a write error or a second write attempt: it is logged safely and
 * reported as `viewRefreshed: false`.
 */
function revalidateConsultation(consultation: ConsultationDetail, operation: Operation): boolean {
  try {
    revalidatePath(CONSULTATION_ROUTES.history(consultation.patientId));
    if (operation !== "create") {
      revalidatePath(CONSULTATION_ROUTES.detail(consultation.id));
      revalidatePath(CONSULTATION_ROUTES.edit(consultation.id));
    }
    return true;
  } catch (error) {
    console.error("[consultations] revalidation failed", { operation, ...describeUnexpectedError(error) });
    return false;
  }
}

async function runWrite(
  operation: Operation,
  input: unknown,
  write: (actor: Awaited<ReturnType<typeof requirePermission>>, input: unknown) => Promise<ConsultationDetail>,
): Promise<ConsultationActionResult<ConsultationWriteReceipt>> {
  let consultation: ConsultationDetail;
  try {
    const actor = await requirePermission(CONSULTATION_PERMISSIONS.write);
    consultation = await write(actor, normalizeVitalSigns(input));
  } catch (error) {
    unstable_rethrow(error); // login redirect and other framework control flow
    const failure = toActionFailure(error);
    if (failure) return failure;
    console.error("[consultations] unexpected error", { operation, ...describeUnexpectedError(error) });
    return unexpectedFailure();
  }

  const viewRefreshed = revalidateConsultation(consultation, operation);
  return { ok: true, data: receipt(consultation), viewRefreshed };
}

/**
 * Creates a DRAFT for an active patient. The responsible veterinarian is the
 * session user. Input: { patientId, ...optional clinical fields }.
 */
export async function createConsultationDraftAction(input: unknown): Promise<ConsultationActionResult<ConsultationWriteReceipt>> {
  return runWrite("create", input, createConsultationDraft);
}

/**
 * Saves changes to a DRAFT. Input: { id, expectedVersion, ...changed fields }.
 * A save without effective changes writes nothing and returns the same version.
 */
export async function updateConsultationDraftAction(input: unknown): Promise<ConsultationActionResult<ConsultationWriteReceipt>> {
  return runWrite("update", input, updateConsultationDraft);
}

/**
 * The current stored version of a consultation, for the explicit "Cargar
 * versión actual" after a conflict on the edit screen. Read-only: checks
 * consultations:read on the session (and the service re-checks it). Returns
 * the same detail the page itself renders for an authorized user.
 */
export async function getConsultationForEditAction(id: unknown): Promise<ConsultationReadResult<ConsultationDetail>> {
  try {
    const actor = await requirePermission(CONSULTATION_PERMISSIONS.read);
    return { ok: true, data: await getConsultationById(actor, id) };
  } catch (error) {
    unstable_rethrow(error);
    const failure = toActionFailure(error);
    if (failure) return failure;
    console.error("[consultations] unexpected error", { operation: "read", ...describeUnexpectedError(error) });
    return unexpectedFailure();
  }
}

/**
 * Saves the last changes and closes the DRAFT in one operation (irreversible).
 * Input: { id, expectedVersion, ...changed fields }.
 */
export async function closeConsultationAction(input: unknown): Promise<ConsultationActionResult<ConsultationWriteReceipt>> {
  return runWrite("close", input, closeConsultation);
}

/**
 * Changes the visit's motivos from its consultation. Input: { visitId, reasons }.
 * Logged in the bitácora on the queue entry (before -> after).
 */
export async function updateVisitReasonsAction(input: unknown): Promise<ConsultationActionResult<{ reasons: VisitReason[] }>> {
  let reasons: VisitReason[];
  try {
    const actor = await requirePermission(CONSULTATION_PERMISSIONS.write);
    reasons = await updateVisitReasons(actor, input);
  } catch (error) {
    unstable_rethrow(error);
    const failure = toActionFailure(error);
    if (failure) return failure;
    console.error("[consultations] unexpected error", { operation: "visit-reasons", ...describeUnexpectedError(error) });
    return unexpectedFailure();
  }
  let viewRefreshed = true;
  try {
    revalidatePath(ROUTES.queue);
  } catch (error) {
    console.error("[consultations] revalidation failed", { operation: "visit-reasons", ...describeUnexpectedError(error) });
    viewRefreshed = false;
  }
  return { ok: true, data: { reasons }, viewRefreshed };
}
