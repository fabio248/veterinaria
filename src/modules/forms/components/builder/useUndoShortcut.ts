"use client";

import { useEffect, useEffectEvent } from "react";

/** Ctrl+Z / Cmd+Z outside text fields calls `onUndo` (a `window` keydown listener). */
export function useUndoShortcut(onUndo: () => void) {
  const undo = useEffectEvent(onUndo);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        undo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
