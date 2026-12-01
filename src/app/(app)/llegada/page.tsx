import type { Metadata } from 'next'

import { arrivalSearchCopy, arrivalTodayCopy } from '@/i18n/es/arrival'
import { formatWeekdayDate } from '@/i18n/es/format'
import { requirePagePermission } from '@/lib/auth/authorize'
import { todayService } from '@/modules/arrival/service/today.service'

import { ArrivalSearch } from './_components/ArrivalSearch'
import { TodayDashboard } from './_components/TodayDashboard'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

export default async function ArrivalPage() {
  const user = await requirePagePermission('queue:manage')
  const summary = await todayService.summary(user)
  return (
    <ArrivalSearch
      subtitle={
        <>
          {formatWeekdayDate(summary.generatedAt)} · {arrivalTodayCopy.nextTurn} <strong>{summary.nextTurnNumber}</strong>
        </>
      }
      dashboard={<TodayDashboard summary={summary} />}
    />
  )
}
