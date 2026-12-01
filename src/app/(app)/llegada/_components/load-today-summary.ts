import 'server-only'

import { unstable_rethrow } from 'next/navigation'

import type { SessionUser } from '@/lib/auth/types'
import { describeUnexpectedError } from '@/lib/describe-error'
import type { TodaySummary } from '@/modules/arrival/schema/today.schema'
import { todayService } from '@/modules/arrival/service/today.service'

/**
 * The /llegada dashboard summary, or null if it fails. The dashboard is extra: a failure
 * must never take the search down (there is no error boundary under /llegada). Next's
 * control-flow errors (redirect, notFound, dynamic rendering) are rethrown untouched.
 */
export async function loadTodaySummary(user: SessionUser): Promise<TodaySummary | null> {
  try {
    return await todayService.summary(user)
  } catch (error) {
    unstable_rethrow(error)
    // Class name and Prisma code only: never the message, stack or SQL.
    console.error('[arrival] the today summary failed to load', describeUnexpectedError(error))
    return null
  }
}
