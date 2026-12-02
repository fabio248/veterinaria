'use client'

import { useEffect, type RefObject } from 'react'

type ModalDialogFocus = {
  initialFocusRef?: RefObject<HTMLElement | null>
  returnFocusRef?: RefObject<HTMLElement | null>
}

/**
 * Keeps a native <dialog> in step with `open`: `showModal()` / `close()` are imperative browser
 * APIs with no declarative attribute for a modal. Also moves focus in on open and back on close.
 */
export function useModalDialog(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  { initialFocusRef, returnFocusRef }: ModalDialogFocus,
) {
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      initialFocusRef?.current?.focus()
    }
    if (!open && dialog.open) {
      dialog.close()
      returnFocusRef?.current?.focus()
    }
  }, [ref, open, initialFocusRef, returnFocusRef])
}
