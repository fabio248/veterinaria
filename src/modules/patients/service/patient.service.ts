import 'server-only'

import { type Prisma } from '@/generated/prisma/client'
import { PatientSpecies, QueueCancelReason, QueueStatus, VisitStatus } from '@/generated/prisma/enums'
import { auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate, runAudited } from '@/lib/audit/audited'
import type { AuditContext, AuditTx } from '@/lib/audit/types'
import { isUniqueViolation } from '@/lib/db-errors'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { normalizeText, tidyText } from '@/lib/text/normalize'
import { clinicToday, clinicYear, dateOnly } from '@/lib/time/clinic-date'

import { queueEntryAudit } from '@/modules/queue/repository/queue-audit'

import { autoFileNumber, canonicalFileNumber, isValidFileNumber } from '../file-number'
import { fileNumberCounterRepository, patientRepository } from '../repository/patient.repository'
import { createPatientSchema, type CreatePatientInput } from '../schema/patient.schema'

type Db = Prisma.TransactionClient | typeof prisma

/** Visits that count as history: a cancelled one was only put back in the queue. */
const RECORD_VISIT_INCLUDE = {
  queueEntry: { include: { broughtBy: true, attendingBy: { select: { id: true, name: true } }, clinicDay: true } },
  // The visit's own consultation (created at «Iniciar atención»): only which one and whether it is open.
  consultation: { select: { id: true, status: true, deletedAt: true } },
} satisfies Prisma.VisitInclude

export const LIVE_VISIT = { status: { not: VisitStatus.CANCELLED } } satisfies Prisma.VisitWhereInput

/** Guards against a pathological run of hand-typed `YYYY-n` numbers. */
const MAX_SKIPS = 50

/**
 * Next free `YYYY-n`, skipping numbers already taken by hand. Must run inside a
 * transaction: the counter row stays locked until commit, and a rollback undoes the
 * bump, so auto numbers have no gaps.
 */
export async function allocateFileNumber(tx: Prisma.TransactionClient, year: number): Promise<string> {
  for (let attempt = 0; attempt < MAX_SKIPS; attempt++) {
    const candidate = autoFileNumber(year, await fileNumberCounterRepository.increment(tx, year))
    if (!(await patientRepository.fileNumberExists(tx, candidate))) return candidate
  }
  throw new Error(`No free file number for ${year} after ${MAX_SKIPS} attempts`)
}

/** Read-only preview of the next auto number; reserves nothing. */
export async function suggestFileNumber(db: Db = prisma, now: Date = new Date()): Promise<string> {
  const year = clinicYear(now)
  let sequence = await fileNumberCounterRepository.current(db, year)
  for (let attempt = 0; attempt < MAX_SKIPS; attempt++) {
    sequence += 1
    const candidate = autoFileNumber(year, sequence)
    if (!(await patientRepository.fileNumberExists(db, candidate))) return candidate
  }
  throw new Error(`No free file number for ${year} after ${MAX_SKIPS} attempts`)
}

/**
 * Creates a patient inside the caller's transaction (the arrival flow creates the
 * owner, patient and queue entry together). Throws `FILE_NUMBER_TAKEN` for a
 * hand-typed number already on file; an auto number racing a hand-typed insert
 * surfaces as a P2002 the caller retries (see `patientService.create`).
 */
export async function createPatient(tx: AuditTx, ctx: AuditContext, input: CreatePatientInput, now: Date = new Date()) {
  const parsed = createPatientSchema.parse(input)

  if (parsed.species === PatientSpecies.OTHER && !parsed.speciesOther) {
    throw new DomainError(ERROR_CODE.SPECIES_OTHER_REQUIRED)
  }

  let fileNumber: string
  if (parsed.fileNumber === null) {
    fileNumber = await allocateFileNumber(tx, clinicYear(now))
  } else {
    fileNumber = canonicalFileNumber(parsed.fileNumber)
    if (!isValidFileNumber(fileNumber)) throw new DomainError(ERROR_CODE.FILE_NUMBER_INVALID)
    if (await patientRepository.fileNumberExists(tx, fileNumber)) {
      throw new DomainError(ERROR_CODE.FILE_NUMBER_TAKEN, { fileNumber })
    }
  }

  const name = tidyText(parsed.name)
  try {
    return await auditedCreate(tx, ctx, 'Patient', {
      fileNumber,
      name,
      nameNorm: normalizeText(name),
      species: parsed.species,
      speciesOther: parsed.species === PatientSpecies.OTHER ? tidyText(parsed.speciesOther ?? '') : null,
      sex: parsed.sex,
      breed: parsed.breed ? tidyText(parsed.breed) : null,
      birthDate: parsed.birthDate ? dateOnly(parsed.birthDate) : null,
      birthDateEstimated: parsed.birthDate ? parsed.birthDateEstimated : false,
      weightKg: parsed.weightKg ?? null,
      ownerId: parsed.ownerId,
    })
  } catch (error) {
    // A concurrent hand-typed insert of the same string won the unique index.
    if (parsed.fileNumber !== null && isUniqueViolation(error, 'fileNumber')) {
      throw new DomainError(ERROR_CODE.FILE_NUMBER_TAKEN, { fileNumber })
    }
    throw error
  }
}

export type FileNumberAvailability = {
  canonical: string
  valid: boolean
  available: boolean
  /** Held by a deleted patient: retired, never reused. */
  retired: boolean
  patient: { id: string; name: string; ownerName: string } | null
}

export type DeleteResult = { patientId: string; ownerDeleted: boolean }

export const patientService = {
  suggestFileNumber,

  /**
   * «Eliminar paciente (registro por error)»: soft delete, only while the patient has
   * no visits. Cancels today's waiting entries, retires the file number (never
   * reused) and also hides the owner if they only existed for this pet. Lock order
   * matches «Iniciar atención»: patient first.
   */
  async deleteByMistake(id: string, ctx: AuditContext, now: Date = new Date()): Promise<DeleteResult> {
    return runAudited(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; ownerId: string }[]>`
        SELECT id, "ownerId" FROM patients WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`
      if (locked.length === 0) throw new DomainError(ERROR_CODE.NOT_FOUND)
      const { ownerId } = locked[0]

      // Sequential: a transaction is one connection.
      const visits = await tx.visit.count({ where: { patientId: id, ...LIVE_VISIT } })
      const records = await tx.medicalRecord.count({ where: { patientId: id } })
      if (visits + records > 0) throw new DomainError(ERROR_CODE.PATIENT_HAS_VISITS)

      const active = await tx.queueEntry.findMany({
        where: { patientId: id, status: { in: [QueueStatus.WAITING, QueueStatus.CALLED] } },
        select: { id: true },
      })
      for (const entry of active) {
        await queueEntryAudit.update(tx, ctx, entry.id, {
          status: QueueStatus.CANCELLED,
          closedAt: now,
          cancelReason: QueueCancelReason.PATIENT_DELETED,
        })
      }

      await auditedDeactivate(tx, ctx, 'Patient', id)

      const otherPets = await tx.patient.count({ where: { ownerId, deletedAt: null } })
      const broughtOthers = await tx.queueEntry.count({ where: { broughtById: ownerId, patientId: { not: id } } })
      const ownerDeleted = otherPets === 0 && broughtOthers === 0
      if (ownerDeleted) await auditedDeactivate(tx, ctx, 'Person', ownerId)
      return { patientId: id, ownerDeleted }
    })
  },

  /** Undo of `deleteByMistake`: only by whoever deleted it, on the same clinic day. */
  async restore(id: string, ctx: AuditContext, now: Date = new Date()) {
    return runAudited(async (tx) => {
      // Same lock as deleteByMistake: a double submit restores (and logs) once.
      await tx.$executeRaw`SELECT 1 FROM patients WHERE id = ${id} FOR UPDATE`
      const patient = await tx.patient.findUnique({ where: { id }, include: { owner: true } })
      if (!patient || patient.deletedAt === null) throw new DomainError(ERROR_CODE.NOT_FOUND)
      if (patient.deletedById !== ctx.actor.id) throw new DomainError(ERROR_CODE.FORBIDDEN)
      if (clinicToday(patient.deletedAt) !== clinicToday(now)) throw new DomainError(ERROR_CODE.NOT_TODAY)

      // Owners are only ever deleted together with their last pet, and a live pet needs a live owner.
      if (patient.owner.deletedAt !== null) await auditedReactivate(tx, ctx, 'Person', patient.ownerId)
      await auditedReactivate(tx, ctx, 'Patient', id)

      const cancelled = await tx.queueEntry.findMany({
        where: {
          patientId: id,
          status: QueueStatus.CANCELLED,
          cancelReason: QueueCancelReason.PATIENT_DELETED,
          clinicDay: { date: dateOnly(clinicToday(now)) },
        },
        select: { id: true },
      })
      for (const entry of cancelled) {
        await queueEntryAudit.update(tx, ctx, entry.id, {
          status: QueueStatus.WAITING,
          closedAt: null,
          cancelReason: null,
        })
      }
      return { patientId: id }
    })
  },

  /** Edit the expediente number later (e.g. the paper number turns up). Same rules as at registration. */
  async changeFileNumber(id: string, value: string, ctx: AuditContext) {
    const fileNumber = canonicalFileNumber(value)
    if (!isValidFileNumber(fileNumber)) throw new DomainError(ERROR_CODE.FILE_NUMBER_INVALID)
    const patient = await prisma.patient.findFirst({ where: { id, deletedAt: null } })
    if (!patient) throw new DomainError(ERROR_CODE.NOT_FOUND)
    if (patient.fileNumber === fileNumber) return { id, fileNumber }
    try {
      await runAudited((tx) => auditedUpdate(tx, ctx, 'Patient', id, { fileNumber }))
    } catch (error) {
      if (isUniqueViolation(error, 'fileNumber')) throw new DomainError(ERROR_CODE.FILE_NUMBER_TAKEN, { fileNumber })
      throw error
    }
    return { id, fileNumber }
  },

  async checkFileNumber(value: string): Promise<FileNumberAvailability> {
    const canonical = canonicalFileNumber(value)
    if (!isValidFileNumber(canonical)) {
      return { canonical, valid: false, available: false, retired: false, patient: null }
    }
    const holder = await prisma.patient.findUnique({ where: { fileNumber: canonical }, include: { owner: true } })
    if (!holder) return { canonical, valid: true, available: true, retired: false, patient: null }
    return {
      canonical,
      valid: true,
      available: false,
      retired: holder.deletedAt !== null,
      patient:
        holder.deletedAt === null
          ? { id: holder.id, name: holder.name, ownerName: `${holder.owner.firstNames} ${holder.owner.lastNames}`.trim() }
          : null,
    }
  },

  /**
   * The expediente placeholder: the patient, the visit being attended (if `visitId`)
   * and whether this is their first visit in the system.
   */
  /**
   * The expediente's header data. Without `visitId` (opened from search, «Ver expediente», a
   * reload…) it falls back to the patient's open consultation, then to one finished today, so
   * the queue actions (continue, take over, reopen) are always reachable from the record.
   */
  async getRecordSummary(id: string, visitId: string | null) {
    const today = dateOnly(clinicToday())
    // The follow-up reads only need the ids, so they start together with the patient lookup.
    const [patient, visit, visitCount, openEntry] = await Promise.all([
      prisma.patient.findFirst({ where: { id, deletedAt: null }, include: { owner: true } }),
      visitId
        ? prisma.visit.findFirst({
            // A cancelled visit (put back in the queue) is not being attended.
            where: { id: visitId, patientId: id, ...LIVE_VISIT },
            include: RECORD_VISIT_INCLUDE,
          })
        : prisma.visit
            .findFirst({
              where: { patientId: id, status: VisitStatus.IN_PROGRESS, queueEntry: { status: QueueStatus.IN_CONSULTATION } },
              orderBy: { createdAt: 'desc' },
              include: RECORD_VISIT_INCLUDE,
            })
            .then(
              (open) =>
                open ??
                prisma.visit.findFirst({
                  where: {
                    patientId: id,
                    status: VisitStatus.COMPLETED,
                    queueEntry: { status: QueueStatus.DONE, clinicDay: { date: today } },
                  },
                  orderBy: { updatedAt: 'desc' },
                  include: RECORD_VISIT_INCLUDE,
                }),
            ),
      prisma.visit.count({ where: { patientId: id, ...LIVE_VISIT } }),
      prisma.queueEntry.findFirst({
        where: {
          patientId: id,
          status: { in: [QueueStatus.WAITING, QueueStatus.CALLED] },
          clinicDay: { date: today },
        },
        orderBy: { arrivedAt: 'desc' },
        select: { id: true, turnNumber: true },
      }),
    ])
    if (!patient) return null
    const isToday = visit ? visit.queueEntry.clinicDay.date.getTime() === today.getTime() : false
    return { patient, visit, isToday, isFirstVisit: visitCount <= 1, openEntry }
  },

  /** What the attach screen shows about a patient (null if missing or deleted). */
  async getArrivalSummary(id: string) {
    const patient = await prisma.patient.findFirst({
      where: { id, deletedAt: null },
      include: {
        owner: true,
        // Distinct past companions, newest first, for «¿Quién lo trae hoy?».
        queueEntries: {
          distinct: ['broughtById'],
          orderBy: { arrivedAt: 'desc' },
          take: 5,
          select: { broughtBy: true },
        },
      },
    })
    if (!patient) return null
    const companions = patient.queueEntries
      .map((entry) => entry.broughtBy)
      .filter((person) => person.id !== patient.ownerId && person.deletedAt === null)
    return { patient, companions }
  },

  /**
   * Standalone create in its own transaction. In auto mode a lost race against a
   * hand-typed number is retried once; the retry skips the taken number.
   */
  async create(input: CreatePatientInput, ctx: AuditContext) {
    const run = () => runAudited((tx) => createPatient(tx, ctx, input))
    try {
      return await run()
    } catch (error) {
      if (input.fileNumber === null && isUniqueViolation(error, 'fileNumber')) return run()
      throw error
    }
  },
}
