import { consultationReportCopy } from '@/i18n/es/reports'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { route } from '@/lib/http/route'
import { CONSULTATION_PERMISSIONS } from '@/modules/consultations/constants'
import { ConsultationPdf } from '@/modules/reports/documents/ConsultationPdf'
import { pdfResponse } from '@/modules/reports/pdf/render'
import { buildConsultationReport } from '@/modules/reports/service/consultation.report'

/** «Imprimir consulta». consultations:read, like the detail screen (the service checks it again). */
export const GET = route({
  permission: CONSULTATION_PERMISSIONS.read,
  handler: async ({ user, params }) => {
    const built = await buildConsultationReport(user, params.id)
    if (!built) throw new DomainError(ERROR_CODE.NOT_FOUND)
    return pdfResponse(<ConsultationPdf report={built.report} />, consultationReportCopy.fileName(built.fileNumber, built.day))
  },
})
