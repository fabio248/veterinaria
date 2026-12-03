'use client'

import { useEffect, useEffectEvent, type RefObject } from 'react'

import { readArrivalSearch } from './handoff'

/**
 * Once, after mount: hands `onRestore` the «Llegada» search this tab last had, so coming back from a
 * result («Volver», «Cancelar», browser Back) shows the same search instead of an empty box. On
 * devices with a fine pointer it also focuses the box, ready to type (on phones the tap focuses it,
 * so the keyboard doesn't cover the screen on arrival). Does nothing unless `enabled` (only «Llegada»
 * opts in). It reads sessionStorage, which the server
 * render can't see, so it can't be an initial value without a hydration mismatch.
 */
export function useArrivalSearchRestore(
  inputRef: RefObject<HTMLInputElement | null>,
  onRestore: (query: string) => void,
  enabled: boolean,
) {
  const restore = useEffectEvent(onRestore)

  useEffect(() => {
    if (!enabled) return
    const saved = readArrivalSearch()
    if (saved) restore(saved)
    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) inputRef.current?.focus()
  }, [inputRef, enabled])
}
