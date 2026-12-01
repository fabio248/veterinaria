/**
 * Browser chrome color (`<meta name="theme-color">`). A meta tag can't read CSS
 * variables, so these mirror `--surface-brand` from src/styles/tokens.css
 * (crimson-665 light, crimson-740 dark). Keep them in sync.
 */
export const BROWSER_THEME_COLOR = {
  LIGHT: '#9b1b21',
  DARK: '#7a1419',
} as const
