import { z } from 'zod'

import { auditReportCopy } from '@/i18n/es/reports'
import { parseAuditLogFilters } from '@/lib/audit/filters'
import { parseAuditLogSort } from '@/lib/audit/sort'
import { route } from '@/lib/http/route'
import { AuditLogPdf } from '@/modules/reports/documents/AuditLogPdf'
import { pdfResponse } from '@/modules/reports/pdf/render'
import { fileDay } from '@/modules/reports/service/meta'
import { buildAuditLogReport } from '@/modules/reports/service/audit-log.report'

/** Up to 1 000 rows with their changes. */
export const maxDuration = 60

/** The bitácora's URL parameters, sent in the body so no filter value ends up in a URL or log. */
const bodySchema = z.record(z.string(), z.string().max(200))

/** «Descargar PDF» on the bitácora: audit:read, like the screen. Same filters and sort it shows. */
export const POST = route({
  permission: 'audit:read',
  body: bodySchema,
  handler: async ({ user, body }) => {
    const report = await buildAuditLogReport(user, parseAuditLogFilters(body), parseAuditLogSort(body))
    return pdfResponse(<AuditLogPdf report={report} />, auditReportCopy.fileName(fileDay()))
  },
})
