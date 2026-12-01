import { can } from '@/lib/auth/authorize'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { route } from '@/lib/http/route'
import { registerNewRequestSchema } from '@/modules/arrival/schema/arrival.schema'
import { arrivalService } from '@/modules/arrival/service/arrival.service'

/** Registers owner + patient and adds them to today's queue in one transaction. */
export const POST = route({
  permission: 'patients:write',
  body: registerNewRequestSchema,
  handler: async ({ body, user }) => {
    // Registering also adds to today's queue.
    if (!can(user, 'queue:manage')) throw new DomainError(ERROR_CODE.FORBIDDEN)
    return arrivalService.registerNewPatient(body, { actor: user })
  },
})
