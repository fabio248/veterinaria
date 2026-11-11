import { can, PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { queueActionBodySchema, queueActionSchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/**
 * `POST /api/queue/entries/:id/:action` — status changes (call, start, no-show…).
 * Idempotent by target state: a resend after a lost response succeeds.
 */
export const POST = route({
  permission: PERMISSION.QUEUE_ATTEND,
  body: queueActionBodySchema,
  handler: ({ params, body, user }) =>
    queueService.act(params.id, queueActionSchema.parse(params.action), user.id, {
      cancelReason: body.reason,
      canManage: can(user, PERMISSION.QUEUE_MANAGE),
    }),
})
