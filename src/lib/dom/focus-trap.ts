/**
 * Keyboard focus containment for popups. A modal <dialog> or an `inert` page keeps focus out of
 * the background, but Tab past the popup's last control still leaves it (to the browser's own
 * toolbar). `trapTab` wraps it instead: Tab on the last stop goes to the first, Shift+Tab on the
 * first goes to the last (WAI-ARIA APG dialog pattern).
 */

const CANDIDATES = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',')

function isTabStop(element: HTMLElement): boolean {
  if (element.tabIndex < 0) return false
  if ((element as HTMLButtonElement).disabled) return false
  // `[inert]` covers React's `inert` prop; `[hidden]` and `display: none` subtrees aren't reachable.
  if (element.closest('[inert], [hidden]')) return false
  if (typeof element.checkVisibility === 'function' && !element.checkVisibility({ visibilityProperty: true })) {
    return false
  }
  return true
}

/** Radios with a name share one tab stop: the checked one, or the first when none is. */
function radioGroupKey(element: HTMLElement): string | null {
  return element instanceof HTMLInputElement && element.type === 'radio' && element.name
    ? `${element.form ? 'form' : 'doc'}:${element.name}`
    : null
}

/** The elements Tab stops at inside `container`, in document order. */
export function tabStops(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(CANDIDATES)).filter(isTabStop)
  const checkedGroups = new Set(
    candidates.filter((element) => (element as HTMLInputElement).checked).map(radioGroupKey).filter(Boolean),
  )
  const seenGroups = new Set<string>()
  return candidates.filter((element) => {
    const group = radioGroupKey(element)
    if (!group) return true
    if (checkedGroups.has(group)) return (element as HTMLInputElement).checked
    if (seenGroups.has(group)) return false
    seenGroups.add(group)
    return true
  })
}

/** Focuses the first tab stop in `container` (or the container itself, if it has none). Returns what got focus. */
export function focusFirst(container: HTMLElement): HTMLElement {
  const target = tabStops(container)[0] ?? container
  target.focus()
  return target
}

/**
 * Keydown handler body: when Tab would leave `container`, moves focus to its other end instead.
 * Works whatever is focused inside (a heading with tabIndex -1, an unchecked radio, the container).
 */
export function trapTab(event: KeyboardEvent, container: HTMLElement): void {
  if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return

  const stops = tabStops(container)
  const active = document.activeElement
  if (stops.length === 0) {
    // Nothing to tab to: keep focus where it is rather than escaping.
    event.preventDefault()
    return
  }
  const first = stops[0]
  const last = stops[stops.length - 1]

  if (!(active instanceof HTMLElement) || !container.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return
  }

  // A radio group is one stop: moving off any of its radios skips the rest of the group.
  const activeGroup = radioGroupKey(active)
  const others = stops.filter((stop) => stop !== active && (!activeGroup || radioGroupKey(stop) !== activeGroup))
  const following = (stop: HTMLElement) => Boolean(active.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING)

  if (event.shiftKey ? !others.some((stop) => !following(stop)) : !others.some(following)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

/**
 * What counts as a popup layer: an open <dialog>, a popover (focus can only be inside one while
 * it's open) or an element managed by `useFocusTrap` (`data-focus-trap`).
 */
const LAYER_SELECTOR = 'dialog[open], [popover], [data-focus-trap]'

/** The innermost popup layer containing `target`, or null when it's on the page itself. */
export function closestLayer(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(LAYER_SELECTOR) : null
}

/**
 * True when this keydown is an Escape meant for `container`: not handled yet, not part of an IME
 * composition, and not coming from a popup nested inside it. With nested popups only the innermost
 * one closes per Escape: a nested `useFocusTrap` handles it first (React bubbles from the inside
 * out) and marks it handled, and a nested native popover or dialog is closed by the browser.
 */
export function isEscapeFor(event: KeyboardEvent, container: HTMLElement): boolean {
  return event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && closestLayer(event.target) === container
}

/** True while a native popup (an open popover or <dialog>) is on screen: the browser closes it on Escape. */
function nativeLayerOpen(): boolean {
  try {
    return document.querySelector('[popover]:popover-open, dialog[open]') !== null
  } catch {
    // A browser without :popover-open: only dialogs can be checked.
    return document.querySelector('dialog[open]') !== null
  }
}

/**
 * True when a document-level Escape belongs to the page itself (e.g. a side panel), not to a
 * popup: not handled yet (a `useFocusTrap` popup calls preventDefault), not from inside a popup
 * layer, and no native popover or dialog open (the browser closes that one first).
 */
export function isPageEscape(event: KeyboardEvent): boolean {
  return (
    event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !closestLayer(event.target) && !nativeLayerOpen()
  )
}
