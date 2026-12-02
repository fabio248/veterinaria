'use client'

import { useCallback, type KeyboardEvent, type RefCallback, type RefObject } from 'react'

import { focusFirst, isEscapeFor, trapTab } from '@/lib/dom/focus-trap'

type FocusTrapOptions = {
  /**
   * Off: the element is left alone (no focus moved, no trap, no Escape), e.g. the queue detail when
   * it sits beside the list on desktop instead of covering it. Switching it re-runs the setup.
   */
  enabled?: boolean
  /**
   * Focused when the popup mounts. By default focus stays where it already is inside the popup
   * (`showModal()`, or a child that focused itself on mount), else goes to the first tab stop. For
   * a destructive confirmation pass the safe choice («Cancelar»), so a stray Enter can't confirm.
   */
  initialFocusRef?: RefObject<HTMLElement | null>
  /**
   * Focused when the popup unmounts, usually the button that opened it. Without it focus goes back
   * to whatever was focused when the popup opened (see `restoreFocus`). Pass it whenever there is a
   * trigger: Safari doesn't focus a tapped button, so there is nothing to go back to otherwise.
   */
  returnFocusRef?: RefObject<HTMLElement | null>
  /**
   * Off: on unmount focus isn't moved back at all, for a caller that decides itself where focus
   * goes after closing (e.g. not after a confirmation that replaces the page).
   */
  restoreFocus?: boolean
  /**
   * Called on Escape inside the popup: it should close it. Only the innermost open popup gets it, so
   * nested popups close one at a time. A native <dialog> without it gets the browser's `cancel`.
   */
  onEscape?: () => void
}

type FocusTrapProps<T extends HTMLElement> = {
  ref: RefCallback<T>
  onKeyDown: (event: KeyboardEvent<T>) => void
  /** Clicks inside on non-focusable content focus the popup itself, so Escape and Tab keep working. */
  tabIndex: -1 | undefined
  /** Marks the element as a popup layer for nested Escape handling (`closestLayer`). */
  'data-focus-trap': '' | undefined
}

function openModal(dialog: HTMLDialogElement) {
  if (dialog.open) return
  // jsdom has no showModal.
  if (typeof dialog.showModal === 'function') dialog.showModal()
  else dialog.setAttribute('open', '')
}

function closeModal(dialog: HTMLDialogElement) {
  if (!dialog.open) return
  if (typeof dialog.close === 'function') dialog.close()
  else dialog.removeAttribute('open')
}

/**
 * Focus management for every modal popup (dialogs, sheets): spread the result on the popup's root,
 * `<dialog {...focusTrap}>` or `<div role="dialog" aria-modal {...focusTrap}>`, and render it only
 * while it's open. Mounting it moves focus in (and opens a <dialog> as modal); Tab and Shift+Tab
 * wrap inside it; Escape calls `onEscape` (innermost popup only); unmounting closes the <dialog>
 * and returns focus to the trigger.
 *
 * No effect: the setup is a ref callback, which React runs as soon as the element is in the DOM
 * (with its children's refs already set) and whose cleanup runs when it leaves; the trap and
 * Escape are a keydown handler. A non-dialog popup still needs the page behind it made `inert`.
 */
export function useFocusTrap<T extends HTMLElement = HTMLElement>({
  enabled = true,
  initialFocusRef,
  returnFocusRef,
  restoreFocus = true,
  onEscape,
}: FocusTrapOptions = {}): FocusTrapProps<T> {
  // Stable while its inputs are (refs are): a new callback would make React re-run the setup.
  const ref = useCallback<RefCallback<T>>(
    (node) => {
      if (!node || !enabled) return
      const opener = document.activeElement
      const previous = opener instanceof HTMLElement && !node.contains(opener) ? opener : null

      if (node instanceof HTMLDialogElement) openModal(node)
      const initial = initialFocusRef?.current
      if (initial) initial.focus()
      else if (!node.contains(document.activeElement)) focusFirst(node)

      return () => {
        // Don't take focus back from wherever something else already moved it.
        const active = document.activeElement
        const focusWasInside = !active || active === document.body || node.contains(active)
        if (node instanceof HTMLDialogElement) closeModal(node)
        const target = returnFocusRef?.current ?? (restoreFocus ? previous : null)
        if (focusWasInside && target?.isConnected) target.focus()
      }
    },
    [enabled, initialFocusRef, returnFocusRef, restoreFocus],
  )

  const onKeyDown = useCallback(
    (event: KeyboardEvent<T>) => {
      if (!enabled) return
      if (onEscape && isEscapeFor(event.nativeEvent, event.currentTarget)) {
        // Handled: outer popups skip it, and a <dialog> doesn't also fire `cancel`.
        event.preventDefault()
        onEscape()
        return
      }
      trapTab(event.nativeEvent, event.currentTarget)
    },
    [enabled, onEscape],
  )

  return { ref, onKeyDown, tabIndex: enabled ? -1 : undefined, 'data-focus-trap': enabled ? '' : undefined }
}
