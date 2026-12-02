import { defaultShouldDehydrateQuery, isServer, QueryClient } from '@tanstack/react-query'

import { ApiRequestError } from '@/lib/http/api-client'

/** Backoff for automatic retries on flaky cellular data: 1 s, then 3 s. */
export const RETRY_DELAYS_MS = [1_000, 3_000] as const

/**
 * Default freshness. Long enough that data the server just prefetched (and hydrated) isn't fetched
 * again on mount; short enough that a screen left open catches up on focus. Every write invalidates
 * the keys it touches, so this only bounds how stale *other people's* changes can look. Live data
 * (the queue) sets its own, shorter value and polls.
 */
export const DEFAULT_STALE_TIME_MS = 30_000

/**
 * Retry only what may not have reached the server (network, timeout, 5xx). A 4xx is an answer:
 * validation, not found, no permission or an expired session won't change by asking again.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < RETRY_DELAYS_MS.length && error instanceof ApiRequestError && error.isTransient
}

export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
}

/** A new client with the app's defaults. Use `getQueryClient` (client) or `getRequestQueryClient` (server). */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_TIME_MS,
        networkMode: 'online',
        retry: shouldRetry,
        retryDelay,
      },
      mutations: {
        networkMode: 'online',
        // A write is never retried blindly: the server may have applied it (see Idempotency-Key in arrivals).
        retry: false,
      },
      dehydrate: {
        // Also send queries still pending when the server finishes rendering, so a server component can
        // start a prefetch without awaiting it and the client picks the promise up (streaming).
        shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) || query.state.status === 'pending',
      },
    },
  })
}

let browserQueryClient: QueryClient | undefined

/**
 * The QueryClient for client components (`Providers`).
 * - Server render: a new client every call, so no cached data leaks between requests or users.
 * - Browser: one client for the whole session. Not `useState`: React drops state created during a
 *   render that suspends before it commits, and there is no Suspense boundary above the provider.
 */
export function getQueryClient(): QueryClient {
  if (isServer) return makeQueryClient()
  browserQueryClient ??= makeQueryClient()
  return browserQueryClient
}
