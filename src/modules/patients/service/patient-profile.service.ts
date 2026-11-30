import 'server-only'

import { z } from 'zod'
import { Prisma } from '@/generated/prisma/client'
import { FormScope } from '@/generated/prisma/enums'
import { auditedUpdate, runAudited } from '@/lib/audit/audited'
import { can, ForbiddenError } from '@/lib/auth/authorize'
import type { SessionUser } from '@/lib/auth/types'
import {
  asFieldValues,
  mergeFieldValues,
  validateFieldValuesPatch,
  type FieldValueErrors,
  type FieldValues,
} from '@/modules/forms/definition/values'
import { resolvePublishedVersion } from '@/modules/forms/service/form.service'

/**
 * «Datos del paciente»: the configurable fields of a patient (dynamic
 * expediente). The screen autosaves patches; each save merges into the stored
 * values under a row lock, so two people editing different fields never
 * overwrite each other. Required fields are flagged, not enforced (round-3
 * decision: blocking an autosave would lose typed data).
 */

const PERMISSION = 'patients:write' as const

export const PROFILE_ERROR = {
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
} as const
export type ProfileErrorCode = (typeof PROFILE_ERROR)[keyof typeof PROFILE_ERROR]

export class PatientProfileError extends Error {
  constructor(
    readonly code: ProfileErrorCode,
    message: string,
    readonly fieldErrors: FieldValueErrors = {},
  ) {
    super(message)
    this.name = 'PatientProfileError'
  }
}

const inputSchema = z.strictObject({
  patientId: z.uuid(),
  formVersionId: z.uuid(),
  fieldValues: z.record(z.string(), z.unknown()),
})

export type PatientProfileSaved = { fieldValues: FieldValues; formVersionId: string; savedAt: string }

export async function updatePatientProfile(actor: SessionUser, input: unknown): Promise<PatientProfileSaved> {
  if (!can(actor, PERMISSION)) throw new ForbiddenError(PERMISSION)
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) throw new PatientProfileError(PROFILE_ERROR.INVALID_INPUT, 'Los datos no tienen el formato esperado.')
  const { patientId, formVersionId, fieldValues: patch } = parsed.data

  return runAudited(async (tx) => {
    const rows = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
      SELECT "deletedAt" FROM "patients" WHERE "id" = ${patientId} FOR UPDATE`
    if (!rows[0] || rows[0].deletedAt) throw new PatientProfileError(PROFILE_ERROR.NOT_FOUND, 'El paciente no existe o fue eliminado.')

    const version = await resolvePublishedVersion(tx, FormScope.PATIENT, formVersionId)
    if (!version) {
      throw new PatientProfileError(PROFILE_ERROR.INVALID_INPUT, 'El formulario cambió. Recarga la página para seguir.')
    }
    const result = validateFieldValuesPatch(version.definition, patch)
    if (!result.ok) throw new PatientProfileError(PROFILE_ERROR.INVALID_INPUT, 'Revisa los campos marcados.', result.errors)

    const stored = await tx.patient.findUniqueOrThrow({ where: { id: patientId }, select: { fieldValues: true } })
    const merged = mergeFieldValues(asFieldValues(stored.fieldValues), result.patch)
    const updated = await auditedUpdate(tx, { actor }, 'Patient', patientId, {
      fieldValues: Object.keys(merged).length > 0 ? (merged as Prisma.InputJsonValue) : Prisma.DbNull,
      formVersionId: version.id,
    })
    return { fieldValues: merged, formVersionId: version.id, savedAt: updated.updatedAt.toISOString() }
  })
}
