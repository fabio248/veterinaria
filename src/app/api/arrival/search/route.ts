import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { searchRequestSchema } from '@/modules/arrival/schema/search.schema'
import { searchService } from '@/modules/arrival/service/search.service'

/** POST, not GET: the query is PII (names, DUI, phone) and must stay out of URLs and logs. */
export const POST = route({
  permission: PERMISSION.ARRIVAL_REGISTER,
  body: searchRequestSchema,
  handler: ({ body }) => searchService.search(body.q),
})
