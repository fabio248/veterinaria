'use client'

import { useEffect, useEffectEvent } from 'react'

/**
 * Calls `onEscape` on Escape anywhere in the document while `active`. Listens on the document
 * because focus can sit on <body> (Safari after a tap), where a wrapper's `onKeyDown` never fires.
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const handleEscape = useEffectEvent(onEscape)

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleEscape()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active])
}
