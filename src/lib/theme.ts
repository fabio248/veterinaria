/**
 * Browser chrome color (`<meta name="theme-color">`). A meta tag can't read CSS
 * variables, so these mirror `--surface-card` from src/styles/tokens.css, the
 * neutral surface of the app header (white light, gray-890 dark). Keep them in sync.
 */
export const BROWSER_THEME_COLOR = {
  LIGHT: '#ffffff',
  DARK: '#1a1e22',
} as const
