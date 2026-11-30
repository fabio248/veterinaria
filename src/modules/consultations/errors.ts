/**
 * Domain errors of the consultation services.
 *
 * - `message` is a safe Spanish text that can be shown to the user. It never
 *   contains clinical values, patient names or submitted input; identifiers
 *   live in separate properties.
 * - `httpStatus` is the suggested response status for future route handlers
 *   and server actions.
 * - A missing permission is not modeled here: the services throw the shared
 *   `ForbiddenError` from `@/lib/auth/authorize` (code FORBIDDEN, 403).
 */
import { z } from "zod";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "@/lib/audit/errors";

export const CONSULTATION_ERROR_CODE = {
  FORBIDDEN: "FORBIDDEN",
  INVALID_INPUT: "INVALID_INPUT",
  PATIENT_NOT_FOUND: "PATIENT_NOT_FOUND",
  PATIENT_INACTIVE: "PATIENT_INACTIVE",
  NOT_FOUND: "NOT_FOUND",
  DEACTIVATED: "DEACTIVATED",
  CLOSED: "CLOSED",
  STALE_VERSION: "STALE_VERSION",
  VISIT_NOT_FOUND: "VISIT_NOT_FOUND",
  VISIT_TAKEN: "VISIT_TAKEN",
} as const;
export type ConsultationErrorCode = (typeof CONSULTATION_ERROR_CODE)[keyof typeof CONSULTATION_ERROR_CODE];

export const CONSULTATION_ERROR_HTTP_STATUS: Record<ConsultationErrorCode, number> = {
  FORBIDDEN: 403,
  // 400, consistent with the existing route handlers' Zod errors.
  INVALID_INPUT: 400,
  PATIENT_NOT_FOUND: 404,
  PATIENT_INACTIVE: 409,
  NOT_FOUND: 404,
  DEACTIVATED: 409,
  CLOSED: 409,
  STALE_VERSION: 409,
  VISIT_NOT_FOUND: 404,
  VISIT_TAKEN: 409,
};

export const CONSULTATION_ERROR_MESSAGES: Record<ConsultationErrorCode, string> = {
  FORBIDDEN: "No tienes permiso para realizar esta acción con consultas.",
  INVALID_INPUT: "Revisa los campos marcados.",
  PATIENT_NOT_FOUND: "El paciente no existe.",
  PATIENT_INACTIVE: "El paciente está desactivado; no se pueden registrar consultas nuevas.",
  NOT_FOUND: "La consulta no existe.",
  DEACTIVATED: "La consulta está desactivada y no se puede modificar.",
  CLOSED: "La consulta está cerrada y es de solo lectura.",
  STALE_VERSION: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
  VISIT_NOT_FOUND: "La visita no existe, no es de este paciente o ya no está en atención.",
  VISIT_TAKEN: "Esta visita ya tiene una consulta. Recarga la página para abrirla.",
};

export abstract class ConsultationError extends Error {
  abstract readonly code: ConsultationErrorCode;

  get httpStatus(): number {
    return CONSULTATION_ERROR_HTTP_STATUS[this.code];
  }
}

/** Field and form messages only; never the submitted values. */
export type ConsultationFieldErrors = Partial<Record<string, string[]>>;

export class ConsultationValidationError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.INVALID_INPUT;

  constructor(
    readonly fieldErrors: ConsultationFieldErrors,
    readonly formErrors: string[] = [],
  ) {
    super(CONSULTATION_ERROR_MESSAGES.INVALID_INPUT);
    this.name = "ConsultationValidationError";
  }

  /** Zod 4 issues carry no input values, so flattening is safe. */
  static fromZod(error: z.ZodError): ConsultationValidationError {
    const { fieldErrors, formErrors } = z.flattenError(error);
    return new ConsultationValidationError(fieldErrors as ConsultationFieldErrors, formErrors);
  }
}

export class ConsultationPatientNotFoundError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.PATIENT_NOT_FOUND;

  constructor(readonly patientId: string) {
    super(CONSULTATION_ERROR_MESSAGES.PATIENT_NOT_FOUND);
    this.name = "ConsultationPatientNotFoundError";
  }
}

export class ConsultationPatientInactiveError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.PATIENT_INACTIVE;

  constructor(readonly patientId: string) {
    super(CONSULTATION_ERROR_MESSAGES.PATIENT_INACTIVE);
    this.name = "ConsultationPatientInactiveError";
  }
}

/** Also used for deactivated consultations on reads, which exclude them. */
export class ConsultationNotFoundError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.NOT_FOUND;

  constructor(readonly consultationId: string) {
    super(CONSULTATION_ERROR_MESSAGES.NOT_FOUND);
    this.name = "ConsultationNotFoundError";
  }
}

export class ConsultationDeactivatedError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.DEACTIVATED;

  constructor(readonly consultationId: string) {
    super(CONSULTATION_ERROR_MESSAGES.DEACTIVATED);
    this.name = "ConsultationDeactivatedError";
  }
}

export class ConsultationClosedError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.CLOSED;

  constructor(readonly consultationId: string) {
    super(CONSULTATION_ERROR_MESSAGES.CLOSED);
    this.name = "ConsultationClosedError";
  }
}

export class ConsultationStaleVersionError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.STALE_VERSION;

  constructor(
    readonly consultationId: string,
    readonly expectedVersion: number,
    readonly currentVersion: number,
  ) {
    super(CONSULTATION_ERROR_MESSAGES.STALE_VERSION);
    this.name = "ConsultationStaleVersionError";
  }
}

/** The visit doesn't exist, belongs to another patient, or was cancelled («Devolver a la cola»). */
export class ConsultationVisitNotFoundError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.VISIT_NOT_FOUND;

  constructor(readonly visitId: string) {
    super(CONSULTATION_ERROR_MESSAGES.VISIT_NOT_FOUND);
    this.name = "ConsultationVisitNotFoundError";
  }
}

/** Another consultation was already created for this visit (at most one per visit). */
export class ConsultationVisitTakenError extends ConsultationError {
  readonly code = CONSULTATION_ERROR_CODE.VISIT_TAKEN;

  constructor(readonly visitId: string) {
    super(CONSULTATION_ERROR_MESSAGES.VISIT_TAKEN);
    this.name = "ConsultationVisitTakenError";
  }
}

export function isConsultationError(error: unknown): error is ConsultationError {
  return error instanceof ConsultationError;
}

/**
 * Translates the audited helpers' errors (src/lib/audit/errors.ts) into
 * domain errors. Anything else is returned unchanged, to be rethrown.
 */
export function fromAuditError(error: unknown): unknown {
  if (error instanceof StaleVersionError) {
    return new ConsultationStaleVersionError(error.id, error.expectedVersion, error.currentVersion);
  }
  if (error instanceof AuditedRecordNotFoundError) return new ConsultationNotFoundError(error.id);
  if (error instanceof AuditedRecordDeactivatedError) return new ConsultationDeactivatedError(error.id);
  return error;
}
