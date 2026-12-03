/**
 * What screens keep in sessionStorage for the tab and could show the next person at a shared
 * computer: the «Llegada» search (owner names, phones, DUIs) and its hand-off to «Nuevo paciente»
 * (`arrival:*`), and the queue's view and scroll (`queue:*`). Cleared on sign-out, and on sign-in as
 * a safety net (a closed session, an expired one, a crash). Request keys (`request-key:*`) stay:
 * they only make a retried write idempotent and hold no personal data.
 */
const USER_STATE_PREFIXES = ['arrival:', 'queue:'] as const

export function clearUserTabState() {
  try {
    const keys: string[] = []
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index)
      if (key && USER_STATE_PREFIXES.some((prefix) => key.startsWith(prefix))) keys.push(key)
    }
    for (const key of keys) sessionStorage.removeItem(key)
  } catch {
    // Storage unavailable: nothing was kept either.
  }
}
