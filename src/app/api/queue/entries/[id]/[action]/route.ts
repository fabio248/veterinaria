import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { QUEUE_ACTION, cancelEntrySchema, queueActionSchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/** `POST /api/queue/entries/:id/:action` — status changes. Idempotent by target state. */
export const POST = route({
  permission: PERMISSION.QUEUE_ATTEND,
  body: cancelEntrySchema,
  handler: async ({ params, body, user }) => {
    const action = queueActionSchema.parse(params.action)
    switch (action) {
      case QUEUE_ACTION.CANCEL:
        return { entry: await queueService.cancel(params.id, body.reason, user.id) }
      case QUEUE_ACTION.RESTORE:
        return { entry: await queueService.restore(params.id, user.id) }
    }
  },
})
