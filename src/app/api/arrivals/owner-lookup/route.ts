import { route } from '@/lib/http/route'
import { ownerLookupSchema } from '@/modules/arrival/schema/arrival.schema'
import { arrivalService } from '@/modules/arrival/service/arrival.service'

/**
 * `POST /api/arrivals/owner-lookup` — owners already on file with the phone or DUI typed in
 * «Nuevo paciente». POST, not GET: the values are PII and must stay out of URLs and logs.
 */
export const POST = route({
  permission: 'patients:read',
  body: ownerLookupSchema,
  handler: ({ body }) => arrivalService.lookupOwner(body),
})
