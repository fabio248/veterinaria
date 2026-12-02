'use client'

import { useCallback, useState } from 'react'

/**
 * Which of the given sections the reader is in («scroll spy»), synchronized with an
 * IntersectionObserver on the elements with those ids. The current section is the last one whose
 * area crosses the top 40% of the viewport. Put the returned ref callback on any element rendered
 * after the sections (their container); it re-observes when the ids change.
 */
export function useActiveSection(ids: readonly string[]): [(element: Element | null) => (() => void) | undefined, string | null] {
  const [active, setActive] = useState<string | null>(null)
  const key = ids.join(' ')

  const ref = useCallback(
    (element: Element | null) => {
      if (!element || key === '') return
      const order = key.split(' ')
      const visible = new Set<string>()
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.add(entry.target.id)
            else visible.delete(entry.target.id)
          }
          const current = order.findLast((id) => visible.has(id))
          if (current) setActive(current)
        },
        { rootMargin: '0px 0px -60% 0px' },
      )
      for (const id of order) {
        const section = document.getElementById(id)
        if (section) observer.observe(section)
      }
      return () => observer.disconnect()
    },
    [key],
  )

  // A section that a search filtered out is no longer current.
  return [ref, active && ids.includes(active) ? active : null]
}
