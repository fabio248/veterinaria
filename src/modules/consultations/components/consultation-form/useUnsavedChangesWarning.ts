"use client";

import { useEffect } from "react";

/**
 * Asks the browser to confirm before closing or reloading the tab while
 * `active` (unsaved changes). Only the native `beforeunload` prompt: no
 * global navigation interception, no router changes. In-app links are not
 * covered by this event.
 */
export function useUnsavedChangesWarning(active: boolean) {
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
}
