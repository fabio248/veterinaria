import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { enqueueRequestSchema } from '@/modules/arrival/schema/arrival.schema'
import { arrivalService } from '@/modules/arrival/service/arrival.service'

/** Adds an existing patient to today's queue. Idempotent by `clientRequestId`. */
export const POST = route({
  permission: PERMISSION.ARRIVAL_REGISTER,
  body: enqueueRequestSchema,
  handler: ({ body, user }) => arrivalService.registerArrival(body, user.id),
})
