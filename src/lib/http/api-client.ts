import { ERROR_CODE, type ApiErrorBody, type ErrorCode } from '@/lib/errors'

/** Requests give up after this long; cellular connections at the clinic can stall. */
export const REQUEST_TIMEOUT_MS = 15_000

export const API_FAILURE = {
  HTTP: 'http',
  NETWORK: 'network',
  TIMEOUT: 'timeout',
} as const

export type ApiFailure = (typeof API_FAILURE)[keyof typeof API_FAILURE]

export class ApiRequestError extends Error {
  constructor(
    readonly failure: ApiFailure,
    readonly status?: number,
    readonly code?: ErrorCode,
    readonly details?: Record<string, unknown>,
  ) {
    super(code ?? failure)
    this.name = 'ApiRequestError'
  }

  /** Worth retrying automatically: the request may not have reached the server. */
  get isTransient(): boolean {
    return this.failure !== API_FAILURE.HTTP || (this.status !== undefined && this.status >= 500)
  }
}

type RequestOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}

/** Aborts on the caller's signal or after the timeout, whichever comes first. */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    },
  }
}

async function request<T>(method: string, path: string, body: unknown, options: RequestOptions): Promise<T> {
  const guard = withTimeout(options.signal, options.timeoutMs ?? REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: guard.signal,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error // caller cancelled (e.g. a newer search): not a failure
    throw new ApiRequestError(guard.timedOut() ? API_FAILURE.TIMEOUT : API_FAILURE.NETWORK)
  } finally {
    guard.dispose()
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as ApiErrorBody | { error: string } | null
    // withPermission (team auth) answers 401/403 with `{ error: "Unauthorized" }`, without a code.
    const structured = payload && typeof payload.error === 'object' ? payload.error : null
    const code =
      structured?.code ??
      (response.status === 401 ? ERROR_CODE.UNAUTHENTICATED : response.status === 403 ? ERROR_CODE.FORBIDDEN : undefined)
    throw new ApiRequestError(API_FAILURE.HTTP, response.status, code, structured?.details)
  }
  return (await response.json()) as T
}

export const api = {
  get: <T>(path: string, options: RequestOptions = {}) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body: unknown, options: RequestOptions = {}) => request<T>('POST', path, body, options),
  patch: <T>(path: string, body: unknown, options: RequestOptions = {}) => request<T>('PATCH', path, body, options),
  delete: <T>(path: string, options: RequestOptions = {}) => request<T>('DELETE', path, undefined, options),
}
