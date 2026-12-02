/**
 * Remembers how the user left «Cola de hoy» (its URL search params and scroll), so arriving at
 * the bare `/cola` from any screen (sidebar, «Ver la cola», back links) restores the same view
 * instead of the default: the queue page does it (QueueBoard), links stay plain `/cola`.
 *
 * The view itself lives in the URL (`?ver=…`: shareable, works with Back/Forward and reload);
 * sessionStorage only mirrors it for the next visit. Tab-scoped and best-effort: blocked storage
 * just means the default view.
 */
const SEARCH_KEY = 'queue:search'
const SCROLL_KEY = 'queue:scroll'

type StoredScroll = { search: string; y: number }

function normalizeSearch(search: string) {
  const trimmed = search.startsWith('?') ? search.slice(1) : search
  return trimmed ? `?${trimmed}` : ''
}

export function rememberQueueSearch(search: string) {
  const value = normalizeSearch(search)
  try {
    if (sessionStorage.getItem(SEARCH_KEY) === value) return
    sessionStorage.setItem(SEARCH_KEY, value)
  } catch {
    // Best-effort.
  }
}

/** The queue's search params the tab last had (`ver=atendidos`), or '' (default view / no storage). */
export function rememberedQueueSearch(): string {
  try {
    return normalizeSearch(sessionStorage.getItem(SEARCH_KEY) ?? '').replace(/^\?/, '')
  } catch {
    return ''
  }
}

export function rememberQueueScroll(search: string, y: number) {
  try {
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ search: normalizeSearch(search), y } satisfies StoredScroll))
  } catch {
    // Best-effort.
  }
}

/** The scroll offset saved for this same view, if any. */
export function savedQueueScroll(search: string): number | null {
  try {
    const raw = sessionStorage.getItem(SCROLL_KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as Partial<StoredScroll>
    return stored.search === normalizeSearch(search) && typeof stored.y === 'number' ? stored.y : null
  } catch {
    return null
  }
}
