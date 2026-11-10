'use client'

import { useEffect, useState } from 'react'

/**
 * True once `active` has stayed true for `afterMs`; resets when it turns false.
 * Used for the loading ladder: nothing for 300 ms, a skeleton, then a «slow
 * connection» line after 4 s.
 */
export function useElapsedFlag(active: boolean, afterMs: number): boolean {
  const [elapsed, setElapsed] = useState(false)

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => setElapsed(true), afterMs)
    return () => {
      clearTimeout(timer)
      setElapsed(false)
    }
  }, [active, afterMs])

  return active && elapsed
}
