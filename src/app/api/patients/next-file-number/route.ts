import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** Read-only preview of the next `YYYY-n`; reserves nothing. */
export const GET = route({
  permission: 'patients:write',
  handler: async () => ({ suggested: await patientService.suggestFileNumber() }),
})
