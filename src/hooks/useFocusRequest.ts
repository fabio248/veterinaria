'use client'

import { useEffect, useEffectEvent, useRef } from 'react'

/**
 * Moves focus after the render that follows a state change, for the cases an event handler
 * can't cover: the element to focus only exists (or is only visible) once React has committed.
 *
 * `request` is an object identifying one request; set a new object to ask again. `focus` returns
 * false when its element isn't there yet: the request then stays pending and is retried whenever
 * `retryKey` changes (e.g. validation errors that render a moment later). Each request moves
 * focus at most once.
 */
export function useFocusRequest<T extends object>(request: T | null, focus: (request: T) => boolean, retryKey?: unknown) {
  const handled = useRef<T | null>(null)
  const tryFocus = useEffectEvent(focus)

  useEffect(() => {
    if (!request || handled.current === request) return
    if (tryFocus(request)) handled.current = request
  }, [request, retryKey])
}
