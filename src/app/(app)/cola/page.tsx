import type { Metadata } from 'next'
import { Suspense } from 'react'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { queueCopy } from '@/i18n/es/queue'
import { fetchFromServer, HydrateClient } from '@/lib/query/server'
import { queueKeys } from '@/modules/queue/query/queue.query'
import { queueService } from '@/modules/queue/service/queue.service'

import { QueueBoard } from './_components/QueueBoard'

export const metadata: Metadata = {
  title: queueCopy.title,
}

/**
 * Server-rendered first snapshot, so a slow connection never starts on an empty screen. It goes into
 * the query cache under the key the board polls; a failure reaches the route's error page, as before.
 */
export default async function QueuePage() {
  const user = await requirePagePermission('queue:manage')
  await fetchFromServer(queueKeys.today(), () => queueService.snapshot())
  return (
    <HydrateClient>
      {/* useSearchParams (the view filter) needs a boundary; the board never suspends on data. */}
      <Suspense>
        <QueueBoard viewer={{ id: user.id, canSupervise: can(user, 'queue:supervise') }} />
      </Suspense>
    </HydrateClient>
  )
}
