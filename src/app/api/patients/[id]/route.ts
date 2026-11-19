import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** «Eliminar paciente (registro por error)»: soft delete while the patient has no visits. */
export const DELETE = route({
  permission: 'patients:write',
  handler: ({ params, user }) => patientService.deleteByMistake(params.id, { actor: user }),
})
