import type { Metadata } from 'next'
import { Suspense } from 'react'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { queueCopy } from '@/i18n/es/queue'
import { queueService } from '@/modules/queue/service/queue.service'

import { QueueBoard } from './_components/QueueBoard'

export const metadata: Metadata = {
  title: queueCopy.title,
}

/** Server-rendered first snapshot, so a slow connection never starts on an empty screen. */
export default async function QueuePage() {
  const user = await requirePagePermission('queue:manage')
  const snapshot = await queueService.snapshot()
  return (
    <Suspense>
      <QueueBoard initialSnapshot={snapshot} viewer={{ id: user.id, canSupervise: can(user, 'queue:supervise') }} />
    </Suspense>
  )
}
