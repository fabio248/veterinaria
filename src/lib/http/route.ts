import 'server-only'

import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'

import { requireUser, type CurrentUser } from '@/lib/auth/current-user'
import { can, type Permission } from '@/lib/auth/permissions'
import { DomainError, ERROR_CODE, ERROR_STATUS, type ApiErrorBody, type ErrorCode } from '@/lib/errors'

const NO_STORE = { 'Cache-Control': 'no-store' }

type Handler<TBody, TOut> = (ctx: {
  user: CurrentUser
  body: TBody
  params: Record<string, string>
  request: NextRequest
}) => Promise<TOut>

/** Next.js route context; dynamic segments arrive as a Promise. */
type RouteContext = { params: Promise<Record<string, string | string[]>> }

type RouteOptions<TBody, TOut> = {
  permission: Permission
  /** Validates the JSON body; omit for GET. */
  body?: z.ZodType<TBody>
  status?: number
  handler: Handler<TBody, TOut>
}

function errorResponse(code: ErrorCode, extra: Omit<ApiErrorBody['error'], 'code' | 'message'> = {}) {
  const body: ApiErrorBody = { error: { code, message: code, ...extra } }
  return NextResponse.json(body, { status: ERROR_STATUS[code], headers: NO_STORE })
}

/** Non-GET requests must come from our own origin (CSRF guard for cookie auth). */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  return origin === null || origin === request.nextUrl.origin
}

/**
 * Route Handler wrapper: auth → permission → origin check → body validation → handler.
 * Maps ZodError → 400 and DomainError → its status; anything else is re-thrown so
 * error monitoring sees it.
 */
export function route<TBody = undefined, TOut = unknown>(options: RouteOptions<TBody, TOut>) {
  return async (request: NextRequest, context?: RouteContext): Promise<NextResponse> => {
    try {
      const user = await requireUser()
      if (!can(user, options.permission)) return errorResponse(ERROR_CODE.FORBIDDEN)
      if (request.method !== 'GET' && !isSameOrigin(request)) return errorResponse(ERROR_CODE.FORBIDDEN)

      let body = undefined as TBody
      if (options.body) {
        const json: unknown = await request.json().catch(() => null)
        body = options.body.parse(json)
      }

      const rawParams = (await context?.params) ?? {}
      const params = Object.fromEntries(
        Object.entries(rawParams).map(([key, value]) => [key, Array.isArray(value) ? value.join('/') : value]),
      )
      const result = await options.handler({ user, body, params, request })
      return NextResponse.json(result, { status: options.status ?? 200, headers: NO_STORE })
    } catch (error) {
      if (error instanceof z.ZodError) {
        return errorResponse(ERROR_CODE.VALIDATION_FAILED, {
          fields: z.flattenError(error).fieldErrors as Record<string, string[]>,
        })
      }
      if (error instanceof DomainError) {
        return errorResponse(error.code, error.details ? { details: error.details } : {})
      }
      throw error
    }
  }
}
