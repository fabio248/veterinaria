/**
 * Browser chrome color (`<meta name="theme-color">`). A meta tag can't read CSS
 * variables, so these mirror `--surface-brand` from src/styles/tokens.css
 * (crimson-700 light, crimson-800 dark). Keep them in sync.
 */
export const BROWSER_THEME_COLOR = {
  LIGHT: '#8b0e13',
  DARK: '#5d090c',
} as const
