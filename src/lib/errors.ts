/**
 * Error codes are what crosses the API; the client maps each to Spanish copy.
 * Spec: agent-os/specs/2026-11-10-arrival-and-queue/tech-v1.md §10.
 */
export const ERROR_CODE = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  DUI_INVALID: 'DUI_INVALID',
  DUI_TAKEN: 'DUI_TAKEN',
  PHONE_INVALID: 'PHONE_INVALID',
  FILE_NUMBER_INVALID: 'FILE_NUMBER_INVALID',
  FILE_NUMBER_TAKEN: 'FILE_NUMBER_TAKEN',
  SPECIES_OTHER_REQUIRED: 'SPECIES_OTHER_REQUIRED',
} as const

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE]

export const ERROR_STATUS = {
  [ERROR_CODE.VALIDATION_FAILED]: 400,
  [ERROR_CODE.UNAUTHENTICATED]: 401,
  [ERROR_CODE.FORBIDDEN]: 403,
  [ERROR_CODE.NOT_FOUND]: 404,
  [ERROR_CODE.DUI_INVALID]: 400,
  [ERROR_CODE.DUI_TAKEN]: 409,
  [ERROR_CODE.PHONE_INVALID]: 400,
  [ERROR_CODE.FILE_NUMBER_INVALID]: 400,
  [ERROR_CODE.FILE_NUMBER_TAKEN]: 409,
  [ERROR_CODE.SPECIES_OTHER_REQUIRED]: 400,
} satisfies Record<ErrorCode, number>

/** Body of every 4xx response. `message` is developer-facing English, never shown to users. */
export type ApiErrorBody = {
  error: {
    code: ErrorCode
    message: string
    fields?: Record<string, string[]>
    details?: Record<string, unknown>
  }
}

export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: Record<string, unknown>,
  ) {
    super(code)
    this.name = 'DomainError'
  }
}
