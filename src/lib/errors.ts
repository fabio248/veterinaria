/**
 * Error codes are what crosses the API; the client maps each to Spanish copy.
 * Spec: agent-os/specs/2026-11-10-arrival-and-queue/tech-v1.md §10.
 */
export const ERROR_CODE = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  DUI_INVALID: 'DUI_INVALID',
  DUI_TAKEN: 'DUI_TAKEN',
  PHONE_INVALID: 'PHONE_INVALID',
  FILE_NUMBER_INVALID: 'FILE_NUMBER_INVALID',
  FILE_NUMBER_TAKEN: 'FILE_NUMBER_TAKEN',
  SPECIES_OTHER_REQUIRED: 'SPECIES_OTHER_REQUIRED',
} as const

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE]

export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: Record<string, unknown>,
  ) {
    super(code)
    this.name = 'DomainError'
  }
}
