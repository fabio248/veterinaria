import { describe, expect, it } from 'vitest'

import { ERROR_CODE } from '@/lib/errors'
import { API_FAILURE, ApiRequestError } from '@/lib/http/api-client'

import { DEFAULT_STALE_TIME_MS, makeQueryClient, retryDelay, shouldRetry } from './query-client'

describe('shouldRetry', () => {
  it('retries a request that may not have reached the server, twice', () => {
    for (const error of [
      new ApiRequestError(API_FAILURE.NETWORK),
      new ApiRequestError(API_FAILURE.TIMEOUT),
      new ApiRequestError(API_FAILURE.HTTP, 503),
    ]) {
      expect(shouldRetry(0, error)).toBe(true)
      expect(shouldRetry(1, error)).toBe(true)
      expect(shouldRetry(2, error)).toBe(false)
    }
  })

  it('never retries an answer from the server (4xx)', () => {
    expect(shouldRetry(0, new ApiRequestError(API_FAILURE.HTTP, 401, ERROR_CODE.UNAUTHENTICATED))).toBe(false)
    expect(shouldRetry(0, new ApiRequestError(API_FAILURE.HTTP, 404, ERROR_CODE.NOT_FOUND))).toBe(false)
    expect(shouldRetry(0, new ApiRequestError(API_FAILURE.HTTP, 409, ERROR_CODE.DUI_TAKEN))).toBe(false)
  })

  it('never retries an error that is not from the API client', () => {
    expect(shouldRetry(0, new Error('boom'))).toBe(false)
  })
})

describe('retryDelay', () => {
  it('waits 1 s, then 3 s', () => {
    expect([retryDelay(0), retryDelay(1), retryDelay(5)]).toEqual([1_000, 3_000, 3_000])
  })
})

describe('makeQueryClient', () => {
  it('keeps data fresh long enough not to refetch what the server just prefetched', () => {
    const client = makeQueryClient()
    expect(client.getDefaultOptions().queries?.staleTime).toBe(DEFAULT_STALE_TIME_MS)
    expect(client.getDefaultOptions().mutations?.retry).toBe(false)
  })

  it('sends pending queries to the client, so a server prefetch can stream', async () => {
    const client = makeQueryClient()
    const shouldDehydrate = client.getDefaultOptions().dehydrate?.shouldDehydrateQuery
    void client.prefetchQuery({ queryKey: ['slow'], queryFn: () => new Promise(() => {}) })
    const pending = client.getQueryCache().find({ queryKey: ['slow'] })
    expect(pending?.state.status).toBe('pending')
    expect(pending && shouldDehydrate?.(pending)).toBe(true)
  })
})
