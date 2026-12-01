/** Expediente numbers: auto `YYYY-n` (no padding) or any hand-typed value, unique case-insensitively. */

export const FILE_NUMBER_MAX_LENGTH = 20

// Hyphen-like characters phone keyboards substitute for "-" (U+2010–U+2015, U+2212).
const DASH_VARIANTS = /[‐-―−]/g
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

/**
 * The only form ever stored or compared: NFKC, dashes folded, trimmed, spaces
 * collapsed, uppercased. Uppercasing is what makes uniqueness case-insensitive.
 */
export function canonicalFileNumber(value: string): string {
  return value
    .normalize('NFKC')
    .replace(DASH_VARIANTS, '-')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

export function isValidFileNumber(canonical: string): boolean {
  return (
    canonical.length > 0 &&
    canonical.length <= FILE_NUMBER_MAX_LENGTH &&
    !CONTROL_CHARACTERS.test(canonical)
  )
}

export function autoFileNumber(year: number, sequence: number): string {
  return `${year}-${sequence}`
}
