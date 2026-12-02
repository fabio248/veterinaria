'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'

import {
  rememberedQueueSearch,
  rememberQueueScroll,
  rememberQueueSearch,
  savedQueueScroll,
} from '@/lib/navigation/queue-return'

/**
 * Synchronizes «Cola de hoy» with sessionStorage (see queue-return), so a round trip to another
 * screen (registering an arrival, the expediente, «Llegada») comes back to the same view and scroll
 * position. Every link keeps pointing at the bare `/cola`: arriving there after leaving the queue on
 * another view restores it through the History API, like the board's own view switch (no request
 * for the page). `search` is the current URL search params (`ver=atendidos`, or '').
 */
export function useQueueReturn(pathname: string, search: string) {
  // The view being restored, until the URL shows it: the mirror below must not overwrite it first.
  const restoring = useRef<string | null>(null)

  // Arriving at the bare /cola (not on every later switch to the default view).
  useEffect(() => {
    const remembered = rememberedQueueSearch()
    if (window.location.search === '' && remembered) {
      restoring.current = remembered
      window.history.replaceState(null, '', `${pathname}?${remembered}`)
    }
  }, [pathname])

  // The view lives in the URL; mirror it for the next visit.
  useEffect(() => {
    if (restoring.current !== null) {
      if (search !== restoring.current) return
      restoring.current = null
    }
    rememberQueueSearch(search)
  }, [search])

  // Save the scroll position for this view. Layout effect: stop listening before the next page's
  // scroll-to-top can overwrite the saved value.
  useLayoutEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => rememberQueueScroll(search, window.scrollY))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [search])

  // Once per arrival, for the view shown after any restore; switching views starts at the top.
  const scrollPending = useRef(true)
  useEffect(() => {
    if (!scrollPending.current || restoring.current !== null) return
    scrollPending.current = false
    const y = savedQueueScroll(search)
    if (!y) return
    // After the router's own scroll handling for this navigation.
    const frame = requestAnimationFrame(() => window.scrollTo(0, y))
    return () => cancelAnimationFrame(frame)
  }, [search])
}
