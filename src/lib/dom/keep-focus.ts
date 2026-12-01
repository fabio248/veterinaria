/**
 * `onPointerDown` for primary actions in sticky footers. Tapping would blur the
 * focused input first; on phones that brings the bottom tab bar back and shifts the
 * footer, so the button moves out from under the finger and the click is lost.
 * Keeping focus where it is leaves the layout still until the click lands.
 * Keyboard activation is unaffected.
 */
export function keepFocus(event: React.PointerEvent) {
  event.preventDefault()
}
