import { dailyQueueReportCopy } from '@/i18n/es/reports'
import { route } from '@/lib/http/route'
import { DailyQueuePdf } from '@/modules/reports/documents/DailyQueuePdf'
import { pdfResponse } from '@/modules/reports/pdf/render'
import { buildDailyQueueReport } from '@/modules/reports/service/daily-queue.report'

/** «Resumen del día (PDF)» on the queue: queue:manage, like the queue screen. */
export const GET = route({
  permission: 'queue:manage',
  handler: async ({ user }) => {
    const { report, day } = await buildDailyQueueReport(user)
    return pdfResponse(<DailyQueuePdf report={report} />, dailyQueueReportCopy.fileName(day))
  },
})
