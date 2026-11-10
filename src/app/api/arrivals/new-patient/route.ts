import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { registerNewRequestSchema } from '@/modules/arrival/schema/arrival.schema'
import { arrivalService } from '@/modules/arrival/service/arrival.service'

/** Registers owner + patient and adds them to today's queue in one transaction. */
export const POST = route({
  permission: PERMISSION.ARRIVAL_REGISTER,
  body: registerNewRequestSchema,
  handler: ({ body, user }) => arrivalService.registerNewPatient(body, user.id),
})
