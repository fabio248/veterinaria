import { patientReportCopy } from '@/i18n/es/reports'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { route } from '@/lib/http/route'
import { PatientRecordPdf } from '@/modules/reports/documents/PatientRecordPdf'
import { pdfResponse } from '@/modules/reports/pdf/render'
import { buildPatientRecordReport } from '@/modules/reports/service/patient-record.report'

/** Rendering a long history takes a few seconds. */
export const maxDuration = 60

/**
 * «Descargar expediente (PDF)». patients:read, like the expediente screen; the clinical history
 * is included only with consultations:read (checked again by the consultation service).
 */
export const GET = route({
  permission: 'patients:read',
  handler: async ({ user, params }) => {
    const report = await buildPatientRecordReport(user, params.id)
    if (!report) throw new DomainError(ERROR_CODE.NOT_FOUND)
    return pdfResponse(<PatientRecordPdf report={report} />, patientReportCopy.fileName(report.patient.fileNumber))
  },
})
