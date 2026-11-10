import { cookies } from 'next/headers'
import { cache } from 'react'

import { parseTheme, THEME_COOKIE, type Theme } from '@/lib/theme'

/** The user's saved theme, read once per request (root layout + shell share it). */
export const readThemePreference = cache(async (): Promise<Theme> => {
  const cookieStore = await cookies()
  return parseTheme(cookieStore.get(THEME_COOKIE)?.value)
})
