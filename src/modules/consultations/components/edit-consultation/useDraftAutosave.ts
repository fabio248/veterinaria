"use client";

import { useEffect, useRef } from "react";
import { BUILDER_AUTOSAVE_MS } from "@/modules/forms/constants";
import { UNSAVED_CHANGES_SCOPE_ATTRIBUTE } from "../consultation-form/useUnsavedChangesWarning";

/** The latest render's handlers, for timers and listeners set up in earlier renders. */
export type DraftAutosaveHandlers = {
  /** Saves what is pending. true when nothing is left unsaved. */
  save: () => Promise<boolean>;
  /** Confirms the close dialog (it may have to wait for a save in flight first). */
  confirmClose: () => Promise<void>;
};

export type DraftAutosaveOptions = {
  handlers: DraftAutosaveHandlers;
  /** Autosave may run now: nothing in flight that needs a decision (conflict, uncertain save, dialog…). */
  active: boolean;
  /** The form has unsaved changes. */
  dirty: boolean;
  /** The form's values: each change restarts the debounce. */
  values: unknown;
  /** In-app links and other forms wait for a save first (unsaved changes, or a save in flight). */
  savesBeforeLeaving: boolean;
  /** Client navigation, after a save before leaving succeeded. */
  navigate: (href: string) => void;
};

type Commits = { count: number; settledAt: number; waiters: (() => void)[] };
type Tracking = { savePromise: Promise<boolean> | null; commits: Commits };

/** Waits for a save in flight and the render of its result. true if there was one. */
async function afterSave(tracking: Tracking): Promise<boolean> {
  if (!tracking.savePromise) return false;
  await tracking.savePromise;
  const { commits } = tracking;
  if (commits.count <= commits.settledAt) await new Promise<void>((resume) => commits.waiters.push(resume));
  return true;
}

/**
 * Keeps a consultation draft saved without the user pressing «Guardar», so nothing typed is lost
 * (Gustavo, 2026-12-02). Synchronizes with systems outside React:
 * - a timer: a save a moment after the last change;
 * - the document: a save when the tab is hidden or the page is left (visibilitychange, pagehide);
 * - page-wide capture listeners: an in-app link, or another form (the shell's «Cerrar sesión»),
 *   waits for a save and then continues; a failed save keeps the user here with its status.
 *
 * Async code that awaited a save continues from the state that save left (its version and baseline),
 * not from the render that started it: `track` marks when a save settles and `afterPendingSave`
 * resolves once that state has been rendered (commits are counted after each render).
 */
export function useDraftAutosave({ handlers, active, dirty, values, savesBeforeLeaving, navigate }: DraftAutosaveOptions) {
  const latest = useRef(handlers);
  const tracking = useRef<Tracking>({ savePromise: null, commits: { count: 0, settledAt: 0, waiters: [] } });

  // After every commit: the handlers of this render, and resume code waiting for a save's state.
  useEffect(() => {
    latest.current = handlers;
    const { commits } = tracking.current;
    commits.count += 1;
    const waiters = commits.waiters;
    commits.waiters = [];
    waiters.forEach((resume) => resume());
  });

  /** Waits for a save in flight and the render of its result. true if there was one. */
  function afterPendingSave(): Promise<boolean> {
    return afterSave(tracking.current);
  }

  /** Waits for a save in flight, then saves what is still pending. true = nothing left unsaved. */
  async function flush(): Promise<boolean> {
    await afterSave(tracking.current);
    return latest.current.save();
  }

  /** Registers a save in flight (manual or automatic), so others can wait for it. */
  function track(run: Promise<boolean>): Promise<boolean> {
    const state = tracking.current;
    const settled = run.then((ok) => {
      state.commits.settledAt = state.commits.count; // its state updates render after this
      return ok;
    });
    state.savePromise = settled;
    void settled.finally(() => {
      if (state.savePromise === settled) state.savePromise = null;
    });
    return settled;
  }

  // Debounced save after the last change.
  useEffect(() => {
    if (!active || !dirty) return;
    const timer = setTimeout(() => void latest.current.save(), BUILDER_AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [active, dirty, values]);

  // Hiding or closing the tab: save now (beforeunload still asks while something is unsaved).
  useEffect(() => {
    function saveWhenHidden() {
      if (document.visibilityState === "hidden") void latest.current.save();
    }
    document.addEventListener("visibilitychange", saveWhenHidden);
    window.addEventListener("pagehide", saveWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", saveWhenHidden);
      window.removeEventListener("pagehide", saveWhenHidden);
    };
  }, []);

  // In-app links while there is something to save: save first, then follow the link. Capture phase,
  // like useUnsavedChangesWarning (which asks only in states autosave doesn't cover).
  useEffect(() => {
    if (!savesBeforeLeaving) return;
    let resubmitting: HTMLFormElement | null = null;
    async function flushLatest() {
      await afterSave(tracking.current);
      return latest.current.save();
    }
    function saveThenFollow(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      void flushLatest().then((saved) => {
        if (saved) navigate(`${destination.pathname}${destination.search}${destination.hash}`);
      });
    }
    // Another form of the page (the app shell's «Cerrar sesión»): save, then submit it again.
    function saveThenSubmit(event: SubmitEvent) {
      if (event.defaultPrevented) return;
      const other = event.target;
      if (!(other instanceof HTMLFormElement) || other.closest(`[${UNSAVED_CHANGES_SCOPE_ATTRIBUTE}]`)) return;
      // Our own resubmission after the save: let it through. requestSubmit dispatches synchronously,
      // before React re-renders and removes this listener, so without this it would be caught again.
      if (resubmitting === other) {
        resubmitting = null;
        return;
      }
      const method = (event.submitter?.getAttribute("formmethod") ?? other.getAttribute("method") ?? "").toLowerCase();
      if (method === "dialog") return;
      event.preventDefault();
      event.stopPropagation();
      const submitter = event.submitter instanceof HTMLElement ? event.submitter : null;
      void flushLatest().then((saved) => {
        if (!saved) return;
        resubmitting = other;
        try {
          other.requestSubmit(submitter as HTMLButtonElement | null);
        } finally {
          resubmitting = null;
        }
      });
    }
    window.addEventListener("click", saveThenFollow, true);
    window.addEventListener("submit", saveThenSubmit, true);
    return () => {
      window.removeEventListener("click", saveThenFollow, true);
      window.removeEventListener("submit", saveThenSubmit, true);
    };
  }, [savesBeforeLeaving, navigate]);

  return {
    /** The latest render's handlers (for code that resumes after an await). */
    latest,
    track,
    afterPendingSave,
    flush,
  };
}
