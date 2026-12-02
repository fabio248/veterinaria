import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LoadingState } from '@/components/ui'
import { arrivalSearchCopy, arrivalTodayCopy } from '@/i18n/es/arrival'
import { formatWeekdayDate } from '@/i18n/es/format'
import { requirePagePermission } from '@/lib/auth/authorize'
import type { TodaySummary } from '@/modules/arrival/schema/today.schema'

import { ArrivalSearch } from './_components/ArrivalSearch'
import { loadTodaySummary } from './_components/load-today-summary'
import { TodaySection } from './_components/TodayDashboard'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

/** « · Próximo turno 12», streamed in once the summary is ready. */
async function NextTurn({ summary }: { summary: Promise<TodaySummary | null> }) {
  const loaded = await summary
  if (!loaded) return null
  const { nextTurnNumber } = loaded
  return (
    <>
      {' · '}
      {arrivalTodayCopy.nextTurn} <strong>{nextTurnNumber}</strong>
    </>
  )
}

async function StreamedDashboard({ summary }: { summary: Promise<TodaySummary | null> }) {
  return <TodaySection summary={await summary} />
}

export default async function ArrivalPage() {
  const user = await requirePagePermission('queue:manage')
  // Not awaited here: the search renders right away and the dashboard streams in. Never
  // rejects (null on failure), so the dashboard can't take the search down.
  const summary = loadTodaySummary(user)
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
