'use client'

import { useEffect } from 'react'

import { makeShellChromeInert } from '@/lib/dom/shell-chrome'

/**
 * While `active`, the app shell's chrome (rendered outside this component's tree) is inert:
 * a modal sheet covers the whole app, so nothing under it should be reachable.
 */
export function useShellChromeInert(active: boolean) {
  useEffect(() => {
    if (!active) return
    return makeShellChromeInert()
  }, [active])
}
