'use client'

import { useEffect } from 'react'

/** Marks the protected form: its own submissions are never asked about. */
export const UNSAVED_CHANGES_SCOPE_ATTRIBUTE = 'data-unsaved-changes-scope'

/** On a link the user picks as an explicit decision to leave (e.g. «Es este» in the duplicate panel). */
export const LEAVE_WITHOUT_ASKING_ATTRIBUTE = 'data-leave-without-asking'

/**
 * Protects a form's typed data from being lost by leaving the page by accident.
 *
 * - Closing or reloading the tab: while `leavePrompt` is set, the native `beforeunload`
 *   prompt (the browser shows its own text).
 * - In-app navigation: a click on any same-origin link of the document (the form's own
 *   «Cancelar» and the app shell's tabs alike) asks `window.confirm(leavePrompt)` first;
 *   cancelling stops the navigation and keeps the form as it is.
 * - Submitting any other form of the page (e.g. «Cerrar sesión») asks the same question.
 *   The protected form is excluded by marking it with UNSAVED_CHANGES_SCOPE_ATTRIBUTE.
 *
 * Listeners run on `window` in the capture phase, before React's delegated handlers
 * (Next's Link included). Modified clicks (new tab), `target` other than `_self`,
 * `download` links, same-page links and links marked LEAVE_WITHOUT_ASKING_ATTRIBUTE are
 * left alone. Programmatic navigation (router.replace after a successful save) and the
 * browser's Back button are not intercepted.
 *
 * Same contract as the consultation forms' hook on feat/clinical-ui-v2, so both can merge into one.
 */
export function useUnsavedChangesWarning(leavePrompt: string | null) {
  useEffect(() => {
    if (!leavePrompt) return
    const prompt = leavePrompt

    function warnUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = ''
    }
    function guardLinks(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return
      }
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(anchor instanceof HTMLAnchorElement)) return
      if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return
      if (anchor.hasAttribute(LEAVE_WITHOUT_ASKING_ATTRIBUTE)) return
      const destination = new URL(anchor.href, window.location.href)
      if (destination.origin !== window.location.origin) return
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return
      if (window.confirm(prompt)) return
      event.preventDefault()
      event.stopPropagation()
    }
    function guardForms(event: SubmitEvent) {
      if (event.defaultPrevented) return
      const form = event.target
      if (!(form instanceof HTMLFormElement)) return
      if (form.closest(`[${UNSAVED_CHANGES_SCOPE_ATTRIBUTE}]`)) return
      const method = (event.submitter?.getAttribute('formmethod') ?? form.getAttribute('method') ?? '').toLowerCase()
      if (method === 'dialog') return
      if (window.confirm(prompt)) return
      event.preventDefault()
      event.stopPropagation()
    }

    window.addEventListener('beforeunload', warnUnload)
    window.addEventListener('click', guardLinks, true)
    window.addEventListener('submit', guardForms, true)
    return () => {
      window.removeEventListener('beforeunload', warnUnload)
      window.removeEventListener('click', guardLinks, true)
      window.removeEventListener('submit', guardForms, true)
    }
  }, [leavePrompt])
}
