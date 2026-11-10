import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { QueueCancelReason, QueueEventType, QueueStatus, type VisitReason } from '@/generated/prisma/enums'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { clinicToday, dateOnly } from '@/lib/time/clinic-date'
import { maskPhone } from '@/modules/people/phone'

import { ACTIVE_STATUSES } from '../constants'
import { queueRepository, type EntryWithRelations } from '../repository/queue.repository'
import type { QueueEntryView } from '../schema/queue.schema'

export type EnqueueInput = {
  patientId: string
  broughtById: string
  clientRequestId: string
  reasons: VisitReason[]
  note?: string
  isEmergency: boolean
  allowDuplicate: boolean
}

function displayName(person: { firstNames: string; lastNames: string }) {
  return `${person.firstNames} ${person.lastNames}`.trim()
}

export function toEntryView(entry: EntryWithRelations, options: { isNewPatient?: boolean } = {}): QueueEntryView {
  const { patient } = entry
  return {
    id: entry.id,
    turnNumber: entry.turnNumber,
    status: entry.status,
    isEmergency: entry.isEmergency,
    reasons: entry.reasons,
    note: entry.note,
    arrivedAt: entry.arrivedAt.toISOString(),
    cancelReason: entry.cancelReason,
    patient: {
      id: patient.id,
      name: patient.name,
      fileNumber: patient.fileNumber,
      species: patient.species,
      speciesOther: patient.speciesOther,
      sex: patient.sex,
      isNew: options.isNewPatient ?? false,
    },
    owner: {
      id: patient.owner.id,
      displayName: displayName(patient.owner),
      phoneMasked: patient.owner.phone ? maskPhone(patient.owner.phone) : null,
    },
    broughtBy:
      entry.broughtById === patient.ownerId
        ? null
        : { id: entry.broughtBy.id, displayName: displayName(entry.broughtBy) },
  }
}

/**
 * Adds a patient to today's queue inside the caller's transaction. Lock order:
 * (advisory key, taken by the caller) → patient → clinic day.
 */
export async function enqueueInTransaction(
  tx: Prisma.TransactionClient,
  input: EnqueueInput,
  actorId: string,
  now: Date = new Date(),
) {
  if (!(await queueRepository.lockLivePatient(tx, input.patientId))) {
    throw new DomainError(ERROR_CODE.PATIENT_DELETED)
  }

  const clinicDate = clinicToday(now)
  await queueRepository.closePastDays(tx, clinicDate)
  const day = await queueRepository.lockClinicDay(tx, clinicDate)

  if (!input.allowDuplicate) {
    const active = await queueRepository.findActiveForPatient(tx, day.id, input.patientId)
    if (active.length > 0) throw new DomainError(ERROR_CODE.DUPLICATE_ACTIVE, { entries: active })
  }

  const turnNumber = day.lastTurnNumber + 1
  await queueRepository.setLastTurnNumber(tx, day.id, turnNumber)

  const entry = await queueRepository.create(tx, {
    clinicDayId: day.id,
    patientId: input.patientId,
    broughtById: input.broughtById,
    turnNumber,
    sortKey: await queueRepository.nextSortKey(tx, day.id),
    isEmergency: input.isEmergency,
    reasons: input.reasons,
    note: input.note || null,
    clientRequestId: input.clientRequestId,
    createdById: actorId,
  })
  await queueRepository.addEvent(tx, { entryId: entry.id, type: QueueEventType.CREATED, actorId })
  return entry
}

async function transitionToday(
  id: string,
  from: readonly QueueStatus[],
  to: QueueStatus,
  data: Prisma.QueueEntryUncheckedUpdateManyInput,
  event: QueueEventType,
  actorId: string,
  now: Date,
) {
  return prisma.$transaction(async (tx) => {
    const entry = await queueRepository.findById(tx, id)
    if (!entry) throw new DomainError(ERROR_CODE.NOT_FOUND)
    if (entry.clinicDay.date.toISOString().slice(0, 10) !== clinicToday(now)) {
      throw new DomainError(ERROR_CODE.NOT_TODAY)
    }
    // Restoring keeps sortKey and the emergency flag, so the entry returns to its place;
    // the day lock serializes it with other order changes.
    await queueRepository.lockClinicDay(tx, clinicToday(now))

    const changed = await queueRepository.transition(tx, id, from, { status: to, ...data })
    if (changed === 0) {
      // A resend after a lost response finds the entry already there: success.
      if (entry.status === to) return toEntryView(entry)
      throw new DomainError(ERROR_CODE.INVALID_TRANSITION, { status: entry.status })
    }
    await queueRepository.addEvent(tx, { entryId: id, type: event, actorId })
    const updated = await queueRepository.findById(tx, id)
    return toEntryView(updated!)
  })
}

export const queueService = {
  async getEntry(id: string) {
    const entry = await queueRepository.findById(prisma, id)
    if (!entry) throw new DomainError(ERROR_CODE.NOT_FOUND)
    return entry
  },

  /** The patient was registered together with this entry (no earlier visits, created moments before). */
  async isFirstEntry(entry: { id: string; patientId: string; arrivedAt: Date; patient: { createdAt: Date } }) {
    const earlier = await prisma.queueEntry.count({
      where: { patientId: entry.patientId, arrivedAt: { lt: entry.arrivedAt }, id: { not: entry.id } },
    })
    return earlier === 0 && entry.arrivedAt.getTime() - entry.patient.createdAt.getTime() < 60_000
  },

  /** Today's active entries for a patient (duplicate warning on the attach screen). */
  async activeEntriesToday(patientId: string, now: Date = new Date()) {
    const entries = await prisma.queueEntry.findMany({
      where: {
        patientId,
        status: { in: [...ACTIVE_STATUSES] },
        clinicDay: { date: dateOnly(clinicToday(now)) },
      },
      select: { id: true, turnNumber: true, status: true, arrivedAt: true },
      orderBy: { turnNumber: 'asc' },
    })
    return entries.map((entry) => ({ ...entry, arrivedAt: entry.arrivedAt.toISOString() }))
  },

  /** «Cancelar turno» / «Deshacer»: WAITING or CALLED → CANCELLED; the turn number stays used. */
  cancel(id: string, reason: QueueCancelReason | undefined, actorId: string, now: Date = new Date()) {
    return transitionToday(
      id,
      [QueueStatus.WAITING, QueueStatus.CALLED],
      QueueStatus.CANCELLED,
      { closedAt: now, cancelReason: reason ?? QueueCancelReason.REGISTERED_BY_MISTAKE },
      QueueEventType.CANCELLED,
      actorId,
      now,
    )
  },

  /** «Restaurar»: back to WAITING at its original place (sortKey and emergency flag untouched). */
  restore(id: string, actorId: string, now: Date = new Date()) {
    return transitionToday(
      id,
      [QueueStatus.CANCELLED],
      QueueStatus.WAITING,
      { closedAt: null, cancelReason: null, noShowAuto: false },
      QueueEventType.RESTORED,
      actorId,
      now,
    )
  },
}
