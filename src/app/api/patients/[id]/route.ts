import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** «Eliminar paciente (registro por error)»: soft delete while the patient has no visits. */
export const DELETE = route({
  permission: PERMISSION.PATIENT_DELETE,
  handler: ({ params, user }) => patientService.deleteByMistake(params.id, user.id),
})
