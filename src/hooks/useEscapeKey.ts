'use client'

import { useEffect, useEffectEvent } from 'react'

import { isPageEscape } from '@/lib/dom/focus-trap'

/**
 * Calls `onEscape` on Escape anywhere in the document while `active`, for page-level panels. Listens
 * on the document because focus can sit on <body> (Safari after a tap), where a wrapper's
 * `onKeyDown` never fires. Skips an Escape meant for a popup (`isPageEscape`), so with a popup open
 * on top only the popup closes. Popups themselves use `useFocusTrap`'s `onEscape`.
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const handleEscape = useEffectEvent(onEscape)

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPageEscape(event)) handleEscape()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active])
}
