import { after } from 'next/server'

import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { queueService } from '@/modules/queue/service/queue.service'

/** Today's queue, grouped by status. Polled every few seconds by every phone. */
export const GET = route({
  permission: PERMISSION.QUEUE_VIEW,
  handler: () => {
    after(() => queueService.closePastDays())
    return queueService.snapshot()
  },
})
