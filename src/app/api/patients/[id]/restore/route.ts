import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** Undo of a delete-by-mistake (same user, same clinic day). */
export const POST = route({
  permission: 'patients:write',
  handler: ({ params, user }) => patientService.restore(params.id, { actor: user }),
})
