import 'server-only'

import { type Prisma } from '@/generated/prisma/client'
import { PatientSpecies, QueueStatus } from '@/generated/prisma/enums'
import { isUniqueViolation } from '@/lib/db-errors'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { normalizeText, tidyText } from '@/lib/text/normalize'
import { clinicToday, clinicYear, dateOnly } from '@/lib/time/clinic-date'

import { autoFileNumber, canonicalFileNumber, isValidFileNumber } from '../file-number'
import { fileNumberCounterRepository, patientRepository } from '../repository/patient.repository'
import { createPatientSchema, type CreatePatientInput } from '../schema/patient.schema'

type Db = Prisma.TransactionClient | typeof prisma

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
export async function createPatient(
  tx: Prisma.TransactionClient,
  input: CreatePatientInput,
  actorId: string,
  now: Date = new Date(),
) {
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
    return await patientRepository.create(tx, {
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
      createdById: actorId,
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

export const patientService = {
  suggestFileNumber,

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
  async getRecordSummary(id: string, visitId: string | null) {
    const patient = await prisma.patient.findFirst({ where: { id, deletedAt: null }, include: { owner: true } })
    if (!patient) return null
    const [visit, visitCount, openEntry] = await Promise.all([
      visitId
        ? prisma.visit.findFirst({
            where: { id: visitId, patientId: id },
            include: { queueEntry: { include: { broughtBy: true } } },
          })
        : null,
      prisma.visit.count({ where: { patientId: id } }),
      prisma.queueEntry.findFirst({
        where: {
          patientId: id,
          status: { in: [QueueStatus.WAITING, QueueStatus.CALLED] },
          clinicDay: { date: dateOnly(clinicToday()) },
        },
        orderBy: { arrivedAt: 'desc' },
        select: { id: true, turnNumber: true },
      }),
    ])
    return { patient, visit, isFirstVisit: visitCount <= 1, openEntry }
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
  async create(input: CreatePatientInput, actorId: string) {
    const run = () => prisma.$transaction((tx) => createPatient(tx, input, actorId))
    try {
      return await run()
    } catch (error) {
      if (input.fileNumber === null && isUniqueViolation(error, 'fileNumber')) return run()
      throw error
    }
  },
}
