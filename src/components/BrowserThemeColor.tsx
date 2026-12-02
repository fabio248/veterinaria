'use client'

import { useTheme } from 'next-themes'

import { useBrowserThemeColor } from '@/hooks/useBrowserThemeColor'

/** Keeps the browser chrome's colour on the forced theme. Renders nothing, so it has no stylesheet. */
export function BrowserThemeColor() {
  const { resolvedTheme } = useTheme()
  useBrowserThemeColor(resolvedTheme)
  return null
}
