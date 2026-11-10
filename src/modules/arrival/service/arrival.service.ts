import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { isUniqueViolation } from '@/lib/db-errors'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { clinicToday } from '@/lib/time/clinic-date'
import { AGE_UNIT, estimateBirthDate } from '@/modules/patients/age'
import { createPatient } from '@/modules/patients/service/patient.service'
import { personService } from '@/modules/people/service/person.service'
import { queueRepository } from '@/modules/queue/repository/queue.repository'
import type { ArrivalResult } from '@/modules/queue/schema/queue.schema'
import { enqueueInTransaction, toEntryView } from '@/modules/queue/service/queue.service'

import {
  BIRTH_KIND,
  enqueueRequestSchema,
  registerNewRequestSchema,
  type BirthInput,
  type EnqueueRequest,
  type RegisterNewRequest,
} from '../schema/arrival.schema'

type BroughtByInput = EnqueueRequest['broughtBy']

async function resolveBroughtBy(
  tx: Prisma.TransactionClient,
  broughtBy: BroughtByInput,
  ownerId: string,
  actorId: string,
): Promise<string> {
  if (!broughtBy) return ownerId
  if ('personId' in broughtBy) {
    const person = await tx.person.findFirst({ where: { id: broughtBy.personId, deletedAt: null } })
    if (!person) throw new DomainError(ERROR_CODE.NOT_FOUND, { field: 'broughtBy' })
    return person.id
  }
  const person = await personService.create(broughtBy.newPerson, actorId, tx)
  return person.id
}

function toBirthDate(birth: BirthInput | undefined, today: string) {
  if (!birth) return {}
  switch (birth.kind) {
    case BIRTH_KIND.DATE:
      return { birthDate: birth.date, birthDateEstimated: false }
    case BIRTH_KIND.APPROX:
      return { birthDate: estimateBirthDate(today, birth.value, birth.unit), birthDateEstimated: true }
    case BIRTH_KIND.UNDER_ONE_MONTH:
      return { birthDate: estimateBirthDate(today, 0, AGE_UNIT.MONTHS), birthDateEstimated: true }
  }
}

/**
 * Starts every create with the idempotency key: a resend (lost response, double tap)
 * returns the stored entry instead of creating a second one.
 */
async function replayIfProcessed(tx: Prisma.TransactionClient, clientRequestId: string, patientId?: string) {
  await queueRepository.lockRequestKey(tx, clientRequestId)
  const existing = await queueRepository.findByRequestKey(tx, clientRequestId)
  if (!existing) return null
  if (patientId !== undefined && existing.patientId !== patientId) {
    throw new DomainError(ERROR_CODE.IDEMPOTENCY_KEY_REUSED)
  }
  return existing
}

export const arrivalService = {
  /** «Agregar a la cola» for a patient already on file. */
  async registerArrival(raw: EnqueueRequest, actorId: string, now: Date = new Date()): Promise<ArrivalResult> {
    const input = enqueueRequestSchema.parse(raw)
    return prisma.$transaction(async (tx) => {
      const replay = await replayIfProcessed(tx, input.clientRequestId, input.patientId)
      if (replay) return { entry: toEntryView(replay), replayed: true }

      const patient = await tx.patient.findFirst({ where: { id: input.patientId, deletedAt: null } })
      if (!patient) throw new DomainError(ERROR_CODE.PATIENT_DELETED)

      const entry = await enqueueInTransaction(
        tx,
        {
          patientId: patient.id,
          broughtById: await resolveBroughtBy(tx, input.broughtBy, patient.ownerId, actorId),
          clientRequestId: input.clientRequestId,
          reasons: input.reasons,
          note: input.note,
          isEmergency: input.isEmergency,
          allowDuplicate: input.allowDuplicate,
        },
        actorId,
        now,
      )
      return { entry: toEntryView(entry), replayed: false }
    })
  },

  /**
   * «Guardar y agregar a la cola»: owner (new or existing), patient, companion and queue
   * entry in one transaction. An auto file number that loses a race against a hand-typed
   * one is retried once; the retry skips the taken number.
   */
  async registerNewPatient(raw: RegisterNewRequest, actorId: string, now: Date = new Date()): Promise<ArrivalResult> {
    const input = registerNewRequestSchema.parse(raw)
    const run = () =>
      prisma.$transaction(async (tx) => {
        const replay = await replayIfProcessed(tx, input.clientRequestId)
        if (replay) return { entry: toEntryView(replay, { isNewPatient: true }), replayed: true }

        let ownerId: string
        if ('personId' in input.owner) {
          const owner = await tx.person.findFirst({ where: { id: input.owner.personId, deletedAt: null } })
          if (!owner) throw new DomainError(ERROR_CODE.NOT_FOUND, { field: 'owner' })
          ownerId = owner.id
        } else {
          ownerId = (await personService.create(input.owner.newPerson, actorId, tx)).id
        }

        const { birth, ...patientFields } = input.patient
        const patient = await createPatient(
          tx,
          { ...patientFields, ...toBirthDate(birth, clinicToday(now)), ownerId },
          actorId,
          now,
        )

        const entry = await enqueueInTransaction(
          tx,
          {
            patientId: patient.id,
            broughtById: await resolveBroughtBy(tx, input.broughtBy, ownerId, actorId),
            clientRequestId: input.clientRequestId,
            reasons: input.reasons,
            note: input.note,
            isEmergency: input.isEmergency,
            allowDuplicate: true,
          },
          actorId,
          now,
        )
        return { entry: toEntryView(entry, { isNewPatient: true }), replayed: false }
      })

    try {
      return await run()
    } catch (error) {
      if (input.patient.fileNumber === null && isUniqueViolation(error, 'fileNumber')) return run()
      throw error
    }
  },
}
