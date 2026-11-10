import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** Read-only preview of the next `YYYY-n`; reserves nothing. */
export const GET = route({
  permission: PERMISSION.ARRIVAL_REGISTER,
  handler: async () => ({ suggested: await patientService.suggestFileNumber() }),
})
