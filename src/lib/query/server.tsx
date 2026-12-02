import 'server-only'

import { dehydrate, HydrationBoundary, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { cache, type ReactNode } from 'react'

import { makeQueryClient } from './query-client'

/**
 * The QueryClient of the current request, for server components. `cache` scopes it to one render:
 * every prefetch in the page lands in the same client, and nothing survives into the next request
 * (never a module-level client on the server: it would share one user's data with the next).
 */
export const getRequestQueryClient: () => QueryClient = cache(makeQueryClient)

/**
 * Put server data in the cache under the key the client reads, without going through the API: the
 * server component already has the user and the service. The client's `queryOptions` (same key)
 * refetch through the API later.
 *
 * Don't await it: the query is dehydrated while pending and streams to the client, so the page
 * renders right away and a client that already holds the key (a return visit) shows it with no
 * pending state. The reading component sits in a `<Suspense>` whose fallback is its skeleton, and
 * the page has no route `loading.tsx` (that would show the skeleton on every navigation). A failed
 * load rejects the client's query, which throws to the error boundary.
 *
 *   void prefetchFromServer(queueKeys.today(), () => queueService.snapshot())
 */
export function prefetchFromServer<TData>(queryKey: QueryKey, load: () => Promise<TData>): Promise<void> {
  return getRequestQueryClient().prefetchQuery({ queryKey, queryFn: load })
}

/** Hands this request's prefetched queries to the client components inside it. */
export function HydrateClient({ children }: { children: ReactNode }) {
  return <HydrationBoundary state={dehydrate(getRequestQueryClient())}>{children}</HydrationBoundary>
}
