const DIACRITICS = /\p{Diacritic}/gu
const NON_ALPHANUMERIC = /[^\p{Letter}\p{Number}]+/gu

/**
 * Search key for names: accent-, case- and punctuation-insensitive, single-spaced.
 * «María  José O'Neil» → "maria jose o neil". Stored in `nameNorm` columns and
 * applied to queries, so Postgres only needs pg_trgm (no unaccent).
 */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(NON_ALPHANUMERIC, ' ')
    .trim()
}

/** Trim and collapse internal whitespace, keeping case and accents (for display values). */
export function tidyText(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}
