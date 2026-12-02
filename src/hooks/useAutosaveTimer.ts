'use client'

import { useEffect, useEffectEvent } from 'react'

/**
 * Autosave timer: calls `save` `delayMs` after the last change while `active`. Every new `change`
 * value restarts the wait; turning inactive cancels it. `save` always runs with the latest render's
 * values (useEffectEvent), so it doesn't restart the timer itself.
 */
export function useAutosaveTimer(active: boolean, change: unknown, save: () => unknown, delayMs: number) {
  const onTimeout = useEffectEvent(save)

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => onTimeout(), delayMs)
    return () => clearTimeout(timer)
  }, [active, change, delayMs])
}
