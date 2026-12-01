/**
 * Result contract of the consultation server actions, and the translation of
 * errors into it. Server-side (it checks the server-only ForbiddenError);
 * client components use its types with `import type` only.
 *
 * Guarantees:
 * - Results never contain submitted values, clinical text, SQL, stack traces
 *   or internal error messages. Messages are the domain's safe Spanish texts
 *   (src/modules/consultations/errors.ts) or one generic text.
 * - A failure never changes what the client holds: the form keeps its local,
 *   unsaved values and decides what to do (e.g. on STALE_VERSION, offer an
 *   explicit reload instead of overwriting).
 */
import { ForbiddenError } from "@/lib/auth/authorize";
import {
  CONSULTATION_ERROR_CODE,
  CONSULTATION_ERROR_MESSAGES,
  ConsultationStaleVersionError,
  ConsultationValidationError,
  isConsultationError,
  type ConsultationErrorCode,
  type ConsultationFieldErrors,
} from "../errors";

export const UNEXPECTED_ERROR_CODE = "UNEXPECTED";
export const UNEXPECTED_ERROR_MESSAGE = "No se pudo completar la operación. Intenta de nuevo; si el problema continúa, avisa a la administración.";

export type ConsultationActionErrorCode = ConsultationErrorCode | typeof UNEXPECTED_ERROR_CODE;

/** Validation failure: per-field and form-level messages (never the values). */
export type ConsultationValidationFailure = {
  ok: false;
  code: typeof CONSULTATION_ERROR_CODE.INVALID_INPUT;
  message: string;
  fieldErrors: ConsultationFieldErrors;
  formErrors: string[];
};

/**
 * Someone else saved first. `currentVersion` is the stored version; the UI
 * keeps the local values and offers to load the current one explicitly.
 */
export type ConsultationStaleVersionFailure = {
  ok: false;
  code: typeof CONSULTATION_ERROR_CODE.STALE_VERSION;
  message: string;
  expectedVersion: number;
  currentVersion: number;
};

/** Every other failure: a code to branch on and a safe message to show. */
export type ConsultationSimpleFailure = {
  ok: false;
  code: Exclude<ConsultationActionErrorCode, "INVALID_INPUT" | "STALE_VERSION">;
  message: string;
};

export type ConsultationActionFailure =
  | ConsultationValidationFailure
  | ConsultationStaleVersionFailure
  | ConsultationSimpleFailure;

/**
 * The write committed. `viewRefreshed` is false when marking the screens as
 * stale failed afterwards: the data IS saved (never retry the write); the UI
 * should only refresh its view (router.refresh()) and may say so.
 */
export type ConsultationActionSuccess<Data> = { ok: true; data: Data; viewRefreshed: boolean };

export type ConsultationActionResult<Data> = ConsultationActionSuccess<Data> | ConsultationActionFailure;

/** Result of a read action (no write, so nothing to refresh). */
export type ConsultationReadResult<Data> = { ok: true; data: Data } | ConsultationActionFailure;

/**
 * What a successful write returns: enough to continue editing (new version)
 * or navigate, and nothing clinical. Pages re-read the record on the server.
 */
export type ConsultationWriteReceipt = {
  id: string;
  patientId: string;
  status: "DRAFT" | "CLOSED";
  version: number;
  /** ISO 8601 instant of the last write. */
  savedAt: string;
};

/**
 * Translates a known error into a failure result, or returns null for an
 * unexpected one (the caller logs it safely and returns unexpectedFailure()).
 * Framework control flow (redirect, notFound) must be rethrown before this.
 */
export function toActionFailure(error: unknown): ConsultationActionFailure | null {
  if (error instanceof ForbiddenError) {
    return { ok: false, code: CONSULTATION_ERROR_CODE.FORBIDDEN, message: CONSULTATION_ERROR_MESSAGES.FORBIDDEN };
  }
  if (error instanceof ConsultationValidationError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      fieldErrors: error.fieldErrors,
      formErrors: error.formErrors,
    };
  }
  if (error instanceof ConsultationStaleVersionError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      expectedVersion: error.expectedVersion,
      currentVersion: error.currentVersion,
    };
  }
  if (isConsultationError(error)) {
    // Remaining domain codes carry only identifiers the client already sent; none are returned.
    return { ok: false, code: error.code as ConsultationSimpleFailure["code"], message: error.message };
  }
  return null;
}

export function unexpectedFailure(): ConsultationSimpleFailure {
  return { ok: false, code: UNEXPECTED_ERROR_CODE, message: UNEXPECTED_ERROR_MESSAGE };
}

const PRISMA_ERROR_CODE = /^P\d{4}$/;

/**
 * The only facts about an unexpected error that may be logged: its class name
 * and, for Prisma errors, the error code (e.g. P2002). Never the message,
 * stack, `meta` or cause, which can contain SQL or submitted clinical values.
 */
export function describeUnexpectedError(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && PRISMA_ERROR_CODE.test(code) ? { name, code } : { name };
}
