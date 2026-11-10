export const THEME = {
  SYSTEM: 'system',
  LIGHT: 'light',
  DARK: 'dark',
} as const

export type Theme = (typeof THEME)[keyof typeof THEME]

export const THEME_COOKIE = 'theme'

/** One year, in seconds. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

const THEMES = new Set<string>(Object.values(THEME))

export function parseTheme(value: string | undefined): Theme {
  return value !== undefined && THEMES.has(value) ? (value as Theme) : THEME.SYSTEM
}

/** Value for `<html data-theme>`; `undefined` lets CSS follow the OS. */
export function themeAttribute(theme: Theme): Exclude<Theme, typeof THEME.SYSTEM> | undefined {
  return theme === THEME.SYSTEM ? undefined : theme
}

/**
 * Browser chrome color (`<meta name="theme-color">`). Mirrors `--surface-brand`
 * from src/styles/_theme.scss (crimson-700 light, crimson-800 dark).
 */
export const BROWSER_THEME_COLOR = {
  LIGHT: '#8b0e13',
  DARK: '#5d090c',
} as const
