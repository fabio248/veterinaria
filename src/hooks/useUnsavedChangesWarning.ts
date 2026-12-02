"use client";

import { useEffect } from "react";

/**
 * Protects a form's local data from being lost by leaving the page.
 *
 * - Closing or reloading the tab: while `active`, the native `beforeunload`
 *   prompt (the browser shows its own text).
 * - In-app navigation: while `leavePrompt` is set, a click on ANY same-origin
 *   link of the document (this screen's own links and the app shell's header,
 *   menu or brand alike) asks `window.confirm(leavePrompt)` first; cancelling
 *   stops the navigation and keeps the form as it is. Client-side navigations
 *   don't fire `beforeunload`, so this is the only thing that covers them.
 *
 * The click listener runs on `window` in the capture phase, before React's own
 * delegated handlers (Next's Link included): when the user cancels, the event
 * is stopped there and no Link ever navigates. Left clicks only; modified clicks
 * (new tab / window), `target` other than `_self`, `download` links, other
 * origins (a full page load: `beforeunload` covers it) and links to this same
 * page (hash only) are left alone, and so are links marked
 * LEAVE_WITHOUT_ASKING_ATTRIBUTE (an explicit choice to drop the form, e.g.
 * «Es este» in the arrival duplicate panel). Programmatic navigation (router.push after a
 * confirmed save) and the browser's Back button are not intercepted.
 *
 * Form submissions get the same question while `leavePrompt` is set: a form of
 * another part of the page (e.g. the app shell's «Cerrar sesión», a server action
 * that signs out and redirects client-side, so `beforeunload` never fires) asks
 * first; cancelling stops the submit in the capture phase, before React starts
 * the action. The protected form itself is excluded by marking it (or an
 * ancestor) with UNSAVED_CHANGES_SCOPE_ATTRIBUTE; `method="dialog"` forms don't
 * navigate and are left alone too.
 */
/** Marks the protected form: its own submissions (save, close) are never asked about. */
export const UNSAVED_CHANGES_SCOPE_ATTRIBUTE = "data-unsaved-changes-scope";

/** On a link the user picks as an explicit decision to leave the form: it never asks. */
export const LEAVE_WITHOUT_ASKING_ATTRIBUTE = "data-leave-without-asking";

export function useUnsavedChangesWarning(active: boolean, leavePrompt: string | null = null) {
  useEffect(() => {
    if (!active) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      // Legacy browsers need returnValue set; the text itself is never shown.
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  useEffect(() => {
    if (!leavePrompt) return;
    const prompt = leavePrompt;
    function guardLinks(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      if (anchor.hasAttribute(LEAVE_WITHOUT_ASKING_ATTRIBUTE)) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return;
      if (window.confirm(prompt)) return;
      event.preventDefault();
      event.stopPropagation();
    }
    function guardForms(event: SubmitEvent) {
      if (event.defaultPrevented) return;
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.closest(`[${UNSAVED_CHANGES_SCOPE_ATTRIBUTE}]`)) return;
      const method = (event.submitter?.getAttribute("formmethod") ?? form.getAttribute("method") ?? "").toLowerCase();
      if (method === "dialog") return;
      if (window.confirm(prompt)) return;
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener("click", guardLinks, true);
    window.addEventListener("submit", guardForms, true);
    return () => {
      window.removeEventListener("click", guardLinks, true);
      window.removeEventListener("submit", guardForms, true);
    };
  }, [leavePrompt]);
}
