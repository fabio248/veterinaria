'use client'

import { useCallback } from 'react'

/** A key older than this belongs to an abandoned attempt, not a lost response. */
const MAX_AGE_MS = 30 * 60_000

type Stored = { key: string; fingerprint: string; at: number }

/**
 * RFC 4122 v4 UUID. `crypto.randomUUID` exists only in secure contexts (HTTPS or localhost), so a
 * phone opening the dev server over the LAN falls back to `getRandomValues`, which works everywhere.
 */
function newRequestKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function storageKey(scope: string) {
  return `request-key:${scope}`
}

function read(scope: string): Stored | null {
  try {
    const raw = sessionStorage.getItem(storageKey(scope))
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}

/**
 * Idempotency key that survives a reload. Resubmitting the *same* request (same
 * fingerprint) reuses its key, so the server returns the first result instead of
 * creating a duplicate after a lost response; a different request gets a new key.
 * Clear it once the server confirmed (2xx).
 */
export function useRequestKey(scope: string) {
  const keyFor = useCallback(
    (fingerprint: string) => {
      const stored = read(scope)
      if (stored && stored.fingerprint === fingerprint && Date.now() - stored.at < MAX_AGE_MS) {
        return stored.key
      }
      const next: Stored = { key: newRequestKey(), fingerprint, at: Date.now() }
      try {
        sessionStorage.setItem(storageKey(scope), JSON.stringify(next))
      } catch {
        // Storage unavailable: the key still protects double taps within this page.
      }
      return next.key
    },
    [scope],
  )

  const clear = useCallback(() => {
    try {
      sessionStorage.removeItem(storageKey(scope))
    } catch {
      // Nothing to clear.
    }
  }, [scope])

  return { keyFor, clear }
}
