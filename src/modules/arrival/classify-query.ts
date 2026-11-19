import { normalizeText } from '@/lib/text/normalize'
import { canonicalDui } from '@/modules/people/dui'
import { canonicalPhone } from '@/modules/people/phone'
import { canonicalFileNumber, isValidFileNumber } from '@/modules/patients/file-number'

export const MIN_TEXT_LENGTH = 2
export const MAX_TEXT_TOKENS = 4
const PARTIAL_PHONE = /^\d{4,7}$/
const HAS_LETTER = /\p{Letter}/u

/**
 * Every interpretation a search query fits. Multi-match on purpose: `2026-1234`
 * is both an expediente and a landline, `71234567` both a phone and maybe a number.
 */
export type ClassifiedQuery = {
  fileNumber: string | null
  dui: string | null
  phone: string | null
  phonePartial: string | null
  email: string | null
  /** Normalized name tokens (≥ 2 chars, at most 4). Empty = no name search. */
  textTokens: string[]
}

export function classifyQuery(raw: string): ClassifiedQuery {
  const query = raw.trim()
  const digits = query.replace(/[\s()+-]/g, '')

  const fileNumber = canonicalFileNumber(query)
  const isEmail = query.includes('@')
  // An email's words («karla.guevara@») would fuzzy-match unrelated names.
  const textTokens = HAS_LETTER.test(query) && !isEmail
    ? normalizeText(query)
        .split(' ')
        .filter((token) => token.length >= MIN_TEXT_LENGTH)
        .slice(0, MAX_TEXT_TOKENS)
    : []

  return {
    fileNumber: isValidFileNumber(fileNumber) ? fileNumber : null,
    dui: canonicalDui(query),
    phone: canonicalPhone(query),
    phonePartial: PARTIAL_PHONE.test(digits) ? digits : null,
    email: isEmail ? query.toLowerCase() : null,
    textTokens,
  }
}

/** Whether the client should send the query at all. */
export function isSearchable(raw: string): boolean {
  const query = raw.trim()
  if (/\d/.test(query)) return query.length >= 1
  return normalizeText(query).replace(/ /g, '').length >= MIN_TEXT_LENGTH
}
