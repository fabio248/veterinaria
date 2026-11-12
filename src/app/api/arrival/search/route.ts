import { route } from '@/lib/http/route'
import { searchRequestSchema } from '@/modules/arrival/schema/search.schema'
import { searchService } from '@/modules/arrival/service/search.service'

/** POST, not GET: the query is PII (names, DUI, phone) and must stay out of URLs and logs. */
export const POST = route({
  permission: 'patients:read',
  body: searchRequestSchema,
  handler: ({ body }) => searchService.search(body.q),
})
