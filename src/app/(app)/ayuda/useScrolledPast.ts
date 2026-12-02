'use client'

import { useCallback, useState } from 'react'

/**
 * Whether an element has scrolled out of view above the viewport, synchronized with an
 * IntersectionObserver. Spread the returned ref callback on the element. False on the server and
 * until the observer reports, so nothing that depends on it flashes in on load.
 */
export function useScrolledPast<T extends Element>() {
  const [scrolledPast, setScrolledPast] = useState(false)
  const ref = useCallback((element: T | null) => {
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => {
      setScrolledPast(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, scrolledPast] as const
}
