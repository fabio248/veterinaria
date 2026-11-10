'use client'

import { useEffect, useState } from 'react'

/**
 * Current time, refreshed every `intervalMs` (wait times, «actualizado hace…»).
 * Starts from `initial` so the server render and hydration agree; ticks after mount.
 */
export function useNow(intervalMs: number, initial: number): number {
  const [now, setNow] = useState(initial)

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, intervalMs)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [intervalMs])

  return now
}
