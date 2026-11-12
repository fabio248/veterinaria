import { route } from '@/lib/http/route'
import { moveEntrySchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/** Subir / Bajar / Pasar al frente. 409 `QUEUE_ORDER_CHANGED` if the neighbour moved meanwhile. */
export const POST = route({
  permission: 'queue:manage',
  body: moveEntrySchema,
  handler: ({ params, body, user }) => queueService.move(params.id, body.direction, body.expectedNeighborId, { actor: user }),
})
