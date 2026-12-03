/**
 * Domain errors of the forms module. `message` is safe Spanish text for the
 * UI; it never contains submitted values. A missing permission is the shared
 * ForbiddenError (src/lib/auth/authorize).
 */
import { z } from "zod";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "@/lib/audit/errors";

export const FORM_ERROR_CODE = {
  INVALID_INPUT: "INVALID_INPUT",
  NOT_FOUND: "NOT_FOUND",
  NOT_A_DRAFT: "NOT_A_DRAFT",
  STALE_VERSION: "STALE_VERSION",
  NOTHING_TO_PUBLISH: "NOTHING_TO_PUBLISH",
  TYPE_CONFLICT: "TYPE_CONFLICT",
} as const;
export type FormErrorCode = (typeof FORM_ERROR_CODE)[keyof typeof FORM_ERROR_CODE];

export const FORM_ERROR_MESSAGES: Record<FormErrorCode, string> = {
  INVALID_INPUT: "Revisa las preguntas marcadas.",
  NOT_FOUND: "El formulario no existe.",
  NOT_A_DRAFT: "Este borrador ya se publicó o se descartó. Recarga la página para seguir.",
  STALE_VERSION: "Otra persona editó este borrador. Recarga para ver la versión actual.",
  NOTHING_TO_PUBLISH: "No hay cambios para publicar.",
  TYPE_CONFLICT:
    "Una pregunta usa el identificador de otra que tuvo otro tipo. Usa «Reemplazar pregunta» para crear una nueva; las respuestas anteriores se conservan.",
};

/** Messages by path, e.g. "sections.0.fields.2.label". Never the values. */
export type FormFieldErrors = Record<string, string[]>;

export abstract class FormError extends Error {
  abstract readonly code: FormErrorCode;
}

export class FormValidationError extends FormError {
  readonly code = FORM_ERROR_CODE.INVALID_INPUT;

  constructor(readonly fieldErrors: FormFieldErrors) {
    super(FORM_ERROR_MESSAGES.INVALID_INPUT);
    this.name = "FormValidationError";
  }

  /** Zod 4 issues carry no input values; paths are joined with dots. */
  static fromZod(error: z.ZodError): FormValidationError {
    const fieldErrors: FormFieldErrors = {};
    for (const issue of error.issues) {
      const path = issue.path.join(".") || "_form";
      (fieldErrors[path] ??= []).push(issue.message);
    }
    return new FormValidationError(fieldErrors);
  }
}

export class FormNotFoundError extends FormError {
  readonly code = FORM_ERROR_CODE.NOT_FOUND;
  constructor() {
    super(FORM_ERROR_MESSAGES.NOT_FOUND);
    this.name = "FormNotFoundError";
  }
}

export class FormNotADraftError extends FormError {
  readonly code = FORM_ERROR_CODE.NOT_A_DRAFT;
  constructor() {
    super(FORM_ERROR_MESSAGES.NOT_A_DRAFT);
    this.name = "FormNotADraftError";
  }
}

export class FormStaleVersionError extends FormError {
  readonly code = FORM_ERROR_CODE.STALE_VERSION;
  constructor(readonly currentVersion: number) {
    super(FORM_ERROR_MESSAGES.STALE_VERSION);
    this.name = "FormStaleVersionError";
  }
}

export class FormNothingToPublishError extends FormError {
  readonly code = FORM_ERROR_CODE.NOTHING_TO_PUBLISH;
  constructor() {
    super(FORM_ERROR_MESSAGES.NOTHING_TO_PUBLISH);
    this.name = "FormNothingToPublishError";
  }
}

export class FormTypeConflictError extends FormError {
  readonly code = FORM_ERROR_CODE.TYPE_CONFLICT;
  /** Keys whose type differs from the one they were first published with. */
  constructor(readonly keys: string[]) {
    super(FORM_ERROR_MESSAGES.TYPE_CONFLICT);
    this.name = "FormTypeConflictError";
  }
}

export function fromFormAuditError(error: unknown): unknown {
  if (error instanceof StaleVersionError) return new FormStaleVersionError(error.currentVersion);
  if (error instanceof AuditedRecordNotFoundError) return new FormNotFoundError();
  if (error instanceof AuditedRecordDeactivatedError) return new FormNotADraftError();
  return error;
}
