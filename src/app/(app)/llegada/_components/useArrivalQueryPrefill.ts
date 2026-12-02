'use client'

import { useEffect, useEffectEvent } from 'react'

import { consumeArrivalQuery } from './handoff'

/**
 * Once, after mount: hands `onPetName` what the user searched for, if it looked like a pet's
 * name (no digits: those are phones or file numbers). It reads sessionStorage, which the server
 * render can't see, so it can't be an initial value without a hydration mismatch.
 */
export function useArrivalQueryPrefill(onPetName: (petName: string) => void) {
  const prefill = useEffectEvent(onPetName)

  useEffect(() => {
    const query = consumeArrivalQuery()
    if (query && /\p{Letter}/u.test(query) && !/\d|@/.test(query)) {
      prefill(query.trim().replace(/^\p{Letter}/u, (letter) => letter.toUpperCase()))
    }
  }, [])
}
