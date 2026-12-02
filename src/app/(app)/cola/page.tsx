import type { Metadata } from 'next'
import { Suspense } from 'react'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { queueCopy } from '@/i18n/es/queue'
import { HydrateClient, prefetchFromServer } from '@/lib/query/server'
import { queueKeys } from '@/modules/queue/query/queue.query'
import { queueService } from '@/modules/queue/service/queue.service'

import { QueueBoard } from './_components/QueueBoard'
import { QueueBoardSkeleton } from './_components/QueueBoardSkeleton'

export const metadata: Metadata = {
  title: queueCopy.title,
}

/**
 * The snapshot is prefetched on the server but not awaited: it streams into the query cache under
 * the key the board polls. The page itself waits only for the permission check, and has no route
 * `loading.tsx`, so coming back to the queue shows the board the browser already holds instead of a
 * skeleton. The skeleton is the board's Suspense fallback: only a first visit (empty cache) sees it.
 * A failed snapshot rejects the board's query and reaches the error page, as before.
 */
export default async function QueuePage() {
  const user = await requirePagePermission('queue:manage')
  void prefetchFromServer(queueKeys.today(), () => queueService.snapshot())
  return (
    <HydrateClient>
      <Suspense fallback={<QueueBoardSkeleton />}>
        <QueueBoard viewer={{ id: user.id, canSupervise: can(user, 'queue:supervise') }} />
      </Suspense>
    </HydrateClient>
  )
}
