import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** Undo of a delete-by-mistake (same user, same clinic day). */
export const POST = route({
  permission: PERMISSION.PATIENT_DELETE,
  handler: ({ params, user }) => patientService.restore(params.id, user.id),
})
