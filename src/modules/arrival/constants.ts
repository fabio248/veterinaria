/**
 * Plain constants of the arrival module. Free of zod, so client components and the i18n catalog
 * can import them without pulling the validation library into their bundle. The schema files
 * re-export them for server callers.
 */

/** Why a row showed up — always shown to the user. */
export const MATCH_FIELD = {
  FILE_NUMBER: 'fileNumber',
  PHONE: 'phone',
  DUI: 'dui',
  EMAIL: 'email',
  PET_NAME: 'petName',
  OWNER_NAME: 'ownerName',
  BROUGHT_BEFORE: 'broughtBefore',
} as const

export type MatchField = (typeof MATCH_FIELD)[keyof typeof MATCH_FIELD]

/** How the birth date of a new patient was given. */
export const BIRTH_KIND = {
  DATE: 'date',
  APPROX: 'approx',
  UNDER_ONE_MONTH: 'underOneMonth',
} as const
