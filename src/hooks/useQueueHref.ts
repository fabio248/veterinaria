'use client'

import { useSyncExternalStore } from 'react'

import { queueHref, subscribeQueueHref } from '@/lib/navigation/queue-return'
import { ROUTES } from '@/lib/routes'

const serverHref = () => ROUTES.queue

/**
 * «Cola de hoy» with the view the user left it on (e.g. `/cola?ver=atendidos`). Renders
 * `/cola` on the server and during hydration, then the remembered view: no mismatch.
 */
export function useQueueHref(): string {
  return useSyncExternalStore(subscribeQueueHref, queueHref, serverHref)
}
