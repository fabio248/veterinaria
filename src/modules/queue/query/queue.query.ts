import { queryOptions } from '@tanstack/react-query'

import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import type { QueueSnapshot } from '@/modules/queue/schema/queue.schema'

/** The board polls this often while the tab is visible. */
export const QUEUE_POLL_MS = 5_000

/**
 * Query keys of the queue. Every queue write invalidates `queueKeys.all`: one command can move
 * entries between lists, so the whole snapshot is refetched.
 */
export const queueKeys = {
  all: ['queue'] as const,
  today: () => [...queueKeys.all, 'today'] as const,
}

export const queueQueries = {
  /**
   * Today's snapshot (plus consultations left open on earlier days). Live data: short staleTime and
   * polling, paused in a background tab. The page prefetches it on the server (`queueService.snapshot`,
   * same shape as `GET /api/queue`).
   */
  today: () =>
    queryOptions({
      queryKey: queueKeys.today(),
      queryFn: ({ signal }) => api.get<QueueSnapshot>(API_ROUTES.queue, { signal }),
      staleTime: 2_000,
      refetchInterval: QUEUE_POLL_MS,
      refetchIntervalInBackground: false,
    }),
}
