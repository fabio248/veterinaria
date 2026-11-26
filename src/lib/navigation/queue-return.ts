import { ROUTES } from '@/lib/routes'

/**
 * Remembers how the user left «Cola de hoy» (its URL search params and scroll), so every
 * «back to the queue» link and redirect lands on the same view instead of the default.
 *
 * The view itself lives in the URL (`?ver=…`: shareable, works with Back/Forward and reload);
 * sessionStorage only mirrors it for links rendered on other screens, which can't read the
 * queue's URL. Tab-scoped and best-effort: blocked storage just means the default view.
 */
const SEARCH_KEY = 'queue:search'
const SCROLL_KEY = 'queue:scroll'

type StoredScroll = { search: string; y: number }

const listeners = new Set<() => void>()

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
    return
  }
  listeners.forEach((listener) => listener())
}

function readQueueSearch(): string {
  try {
    return normalizeSearch(sessionStorage.getItem(SEARCH_KEY) ?? '')
  } catch {
    return ''
  }
}

/** The queue URL with the view the user last had open (`/cola` on the server and by default). */
export function queueHref(): string {
  return `${ROUTES.queue}${readQueueSearch()}`
}

/** For `useSyncExternalStore`: same-tab updates plus other tabs' writes. */
export function subscribeQueueHref(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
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
