/**
 * Codes, HTTP statuses and user-facing messages of the consultation errors.
 * Plain data, free of zod: client components import the messages from here.
 * `errors.ts` (the error classes) re-exports everything for server callers.
 */
export const CONSULTATION_ERROR_CODE = {
  FORBIDDEN: "FORBIDDEN",
  INVALID_INPUT: "INVALID_INPUT",
  PATIENT_NOT_FOUND: "PATIENT_NOT_FOUND",
  PATIENT_INACTIVE: "PATIENT_INACTIVE",
  NOT_FOUND: "NOT_FOUND",
  DEACTIVATED: "DEACTIVATED",
  CLOSED: "CLOSED",
  STALE_VERSION: "STALE_VERSION",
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
};
