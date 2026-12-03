'use client'

import { useEffect } from 'react'

/** While `active`, the browser asks before closing or reloading the tab (`beforeunload`). */
export function useBeforeUnloadWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
