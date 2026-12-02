'use client'

import { useEffect } from 'react'

import { BROWSER_THEME_COLOR } from '@/lib/theme'

/**
 * `viewport.themeColor` (app/layout.tsx) follows the OS via media queries. When the user
 * forces a theme with the toggle, point the browser chrome at that theme instead.
 */
export function useBrowserThemeColor(resolvedTheme: string | undefined) {
  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'dark') return
    const color = resolvedTheme === 'dark' ? BROWSER_THEME_COLOR.DARK : BROWSER_THEME_COLOR.LIGHT
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = color
    }
  }, [resolvedTheme])
}
