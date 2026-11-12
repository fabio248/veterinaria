import { can } from '@/lib/auth/authorize'
import { route } from '@/lib/http/route'
import { queueActionBodySchema, queueActionSchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/**
 * `POST /api/queue/entries/:id/:action` — status changes (call, start, no-show…).
 * Idempotent by target state: a resend after a lost response succeeds.
 */
export const POST = route({
  permission: 'queue:manage',
  body: queueActionBodySchema,
  handler: ({ params, body, user }) =>
    queueService.act(params.id, queueActionSchema.parse(params.action), { actor: user }, {
      cancelReason: body.reason,
      canManage: can(user, 'queue:supervise'),
    }),
})
