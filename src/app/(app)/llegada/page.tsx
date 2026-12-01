import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '@/components/ui'
import { arrivalSearchCopy, arrivalTodayCopy } from '@/i18n/es/arrival'
import { formatWeekdayDate } from '@/i18n/es/format'
import { requirePagePermission } from '@/lib/auth/authorize'
import type { TodaySummary } from '@/modules/arrival/schema/today.schema'
import { todayService } from '@/modules/arrival/service/today.service'

import { ArrivalSearch } from './_components/ArrivalSearch'
import { TodayDashboard } from './_components/TodayDashboard'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

/** « · Próximo turno 12», streamed in once the summary is ready. */
async function NextTurn({ summary }: { summary: Promise<TodaySummary> }) {
  const { nextTurnNumber } = await summary
  return (
    <>
      {' · '}
      {arrivalTodayCopy.nextTurn} <strong>{nextTurnNumber}</strong>
    </>
  )
}

async function StreamedDashboard({ summary }: { summary: Promise<TodaySummary> }) {
  return <TodayDashboard summary={await summary} />
}

export default async function ArrivalPage() {
  const user = await requirePagePermission('queue:manage')
  // Not awaited here: the search renders right away and the dashboard streams in.
  const summary = todayService.summary(user)
  return (
    <ArrivalSearch
      subtitle={
        <>
          {formatWeekdayDate(new Date().toISOString())}
          <Suspense fallback={null}>
            <NextTurn summary={summary} />
          </Suspense>
        </>
      }
      dashboard={
        <Suspense fallback={<LoadingState label={arrivalTodayCopy.loading} rows={3} />}>
          <StreamedDashboard summary={summary} />
        </Suspense>
      }
    />
  )
}
