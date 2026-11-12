/**
 * Carries the search text into «Nuevo paciente» without putting it in the URL
 * (names are PII). Session-scoped and best-effort: storage can be unavailable.
 */
const ARRIVAL_QUERY_KEY = 'arrival:query'

export function rememberArrivalQuery(query: string) {
  try {
    sessionStorage.setItem(ARRIVAL_QUERY_KEY, query)
  } catch {
    // Private mode or blocked storage: the form just starts empty.
  }
}

/** Reads once: a later visit to the form starts empty. */
export function consumeArrivalQuery(): string | null {
  try {
    const value = sessionStorage.getItem(ARRIVAL_QUERY_KEY)
    sessionStorage.removeItem(ARRIVAL_QUERY_KEY)
    return value
  } catch {
    return null
  }
}
