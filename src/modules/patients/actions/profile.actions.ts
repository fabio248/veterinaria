'use server'

import { revalidatePath } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'

import { ForbiddenError, requirePermission } from '@/lib/auth/authorize'
import { ROUTES } from '@/lib/routes'
import { describeUnexpectedError } from '@/modules/consultations/actions/action-result'
import type { FieldValueErrors } from '@/modules/forms/definition/values'

import { PatientProfileError, updatePatientProfile, type PatientProfileSaved } from '../service/patient-profile.service'

export type PatientProfileResult =
  | { ok: true; data: PatientProfileSaved }
  | { ok: false; code: string; message: string; fieldErrors?: FieldValueErrors }

/** Autosave of «Datos del paciente». Input: { patientId, formVersionId, fieldValues: patch }. */
export async function savePatientProfileAction(input: unknown): Promise<PatientProfileResult> {
  try {
    const actor = await requirePermission('patients:write')
    const data = await updatePatientProfile(actor, input)
    const patientId = (input as { patientId?: unknown })?.patientId
    if (typeof patientId === 'string') {
      try {
        revalidatePath(ROUTES.patientRecord(patientId))
      } catch (error) {
        console.error('[patients] revalidation failed', describeUnexpectedError(error))
      }
    }
    return { ok: true, data }
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof ForbiddenError) return { ok: false, code: 'FORBIDDEN', message: 'No tienes permiso para editar pacientes.' }
    if (error instanceof PatientProfileError) {
      return { ok: false, code: error.code, message: error.message, fieldErrors: error.fieldErrors }
    }
    console.error('[patients] unexpected error', { operation: 'profile', ...describeUnexpectedError(error) })
    return { ok: false, code: 'UNEXPECTED', message: 'No se pudo guardar. Intenta de nuevo.' }
  }
}
