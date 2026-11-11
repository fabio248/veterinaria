import { z } from 'zod'

import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

const bodySchema = z.object({ fileNumber: z.string().max(40) })

/** Change the expediente number later. 409 FILE_NUMBER_TAKEN if another patient (even deleted) holds it. */
export const PATCH = route({
  permission: PERMISSION.PATIENT_EDIT,
  body: bodySchema,
  handler: ({ params, body, user }) => patientService.changeFileNumber(params.id, body.fileNumber, user.id),
})
