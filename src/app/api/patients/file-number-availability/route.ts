import { PERMISSION } from '@/lib/auth/permissions'
import { route } from '@/lib/http/route'
import { patientService } from '@/modules/patients/service/patient.service'

/** `?value=` — a file number is not PII, so a GET query string is fine here. */
export const GET = route({
  permission: PERMISSION.ARRIVAL_REGISTER,
  handler: ({ request }) => patientService.checkFileNumber(request.nextUrl.searchParams.get('value') ?? ''),
})
