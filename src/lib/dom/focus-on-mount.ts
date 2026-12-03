/**
 * Ref callback: moves focus to the element when it mounts (`<h2 ref={focusOnMount} tabIndex={-1}>`).
 * Use it instead of an effect for «focus this when it appears»; pair it with a `key` on the
 * component when a new item should take focus again. Module-level on purpose: an inline arrow
 * would be a new ref every render and refocus each time.
 */
export function focusOnMount(element: HTMLElement | null) {
  element?.focus()
}

/**
 * Whether the main pointer is fine and can hover (a mouse or trackpad). On touch devices
 * focusing an input opens the keyboard over the screen, so «ready to type» focus is desktop-only.
 */
export function hasFinePointer(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches)
}
