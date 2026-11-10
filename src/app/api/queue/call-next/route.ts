import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { callNextSchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/** «Llamar siguiente»: 409 `QUEUE_HEAD_CHANGED` if the head is no longer the one the user saw. */
export const POST = route({
  permission: PERMISSION.QUEUE_ATTEND,
  body: callNextSchema,
  handler: ({ body, user }) => queueService.callNext(body.expectedEntryId, user.id),
})
