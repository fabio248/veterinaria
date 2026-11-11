import 'server-only'

import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { cache } from 'react'

import { env } from '@/lib/config'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { ROUTES } from '@/lib/routes'

import type { UserRole } from './permissions'

export type CurrentUser = {
  id: string
  displayName: string
  role: UserRole
}

const DEV_USER: CurrentUser = {
  id: 'dev-user',
  displayName: 'Usuario de prueba',
  role: 'dev',
}

/**
 * The signed-in user, or null. Seam for the auth module: until it lands, only the
 * dev stub (AUTH_DEV_STUB) signs anyone in.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Authentication is per request. Without this, a page whose only "request" input is this
  // check (the dev stub reads env, not cookies) gets prerendered at build time — patient data
  // baked into static HTML and the check run once, at build.
  await connection()
  return env.authConfig().devStub ? DEV_USER : null
})

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (user === null) throw new DomainError(ERROR_CODE.UNAUTHENTICATED)
  return user
}

/**
 * For Server Component pages: every page that reads patient data calls this itself.
 * A check in the layout alone is not enough (layouts don't re-run on navigation).
 */
export async function requirePageUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (user === null) redirect(ROUTES.signIn)
  return user
}
