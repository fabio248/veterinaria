import { route } from '@/lib/http/route'
import { enqueueRequestSchema } from '@/modules/arrival/schema/arrival.schema'
import { arrivalService } from '@/modules/arrival/service/arrival.service'

/** Adds an existing patient to today's queue. Idempotent by `clientRequestId`. */
export const POST = route({
  permission: 'queue:manage',
  body: enqueueRequestSchema,
  handler: ({ body, user }) => arrivalService.registerArrival(body, { actor: user }),
})
