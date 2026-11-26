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

/**
 * The «Llegada» search box, kept for the tab session: picking the wrong result and tapping
 * «Volver» / «Cancelar» brings back the same search instead of an empty box. Cleared once an
 * arrival is registered, so «Siguiente llegada» starts empty. Not in the URL: names are PII.
 */
const ARRIVAL_SEARCH_KEY = 'arrival:search'

export function saveArrivalSearch(query: string) {
  try {
    if (query) sessionStorage.setItem(ARRIVAL_SEARCH_KEY, query)
    else sessionStorage.removeItem(ARRIVAL_SEARCH_KEY)
  } catch {
    // Best-effort.
  }
}

export function readArrivalSearch(): string {
  try {
    return sessionStorage.getItem(ARRIVAL_SEARCH_KEY) ?? ''
  } catch {
    return ''
  }
}

export function clearArrivalSearch() {
  saveArrivalSearch('')
}
