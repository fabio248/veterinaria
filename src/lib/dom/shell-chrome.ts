/**
 * The app shell's persistent chrome (skip link, header, sidebar, tab bar). A modal sheet
 * makes it inert together with the page content, so keyboard and screen-reader users
 * can't reach controls hidden under the scrim.
 */
export const SHELL_CHROME_SELECTOR = '[data-shell-chrome]'

/** Sets `inert` on the shell chrome; returns the undo. */
export function makeShellChromeInert(): () => void {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(SHELL_CHROME_SELECTOR))
  for (const element of elements) element.inert = true
  return () => {
    for (const element of elements) element.inert = false
  }
}
