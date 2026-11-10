import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { updateEntrySchema } from '@/modules/queue/schema/queue.schema'
import { queueService } from '@/modules/queue/service/queue.service'

/** «Marcar / Quitar emergencia». */
export const PATCH = route({
  permission: PERMISSION.QUEUE_REORDER,
  body: updateEntrySchema,
  handler: ({ params, body, user }) => queueService.setEmergency(params.id, body.isEmergency, user.id),
})
