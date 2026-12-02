import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { PatientSpecies } from '@/generated/prisma/enums'
import { runAudited } from '@/lib/audit/audited'
import type { AuditContext, AuditTx } from '@/lib/audit/types'
import { isUniqueViolation } from '@/lib/db-errors'
import { prisma } from '@/lib/prisma'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { normalizeText } from '@/lib/text/normalize'
import { clinicToday } from '@/lib/time/clinic-date'
import { AGE_UNIT, estimateBirthDate } from '@/modules/patients/age'
import { createPatient } from '@/modules/patients/service/patient.service'
import { canonicalDui } from '@/modules/people/dui'
import { canonicalPhone, maskPhone } from '@/modules/people/phone'
import { personService } from '@/modules/people/service/person.service'
import { queueRepository } from '@/modules/queue/repository/queue.repository'
import type { ArrivalResult } from '@/modules/queue/schema/queue.schema'
import { enqueueInTransaction, toEntryView } from '@/modules/queue/service/queue.service'

import {
  BIRTH_KIND,
  enqueueRequestSchema,
  registerNewRequestSchema,
  type BirthInput,
  type DuplicatePatientCandidate,
  type DuplicatePersonCandidate,
  type EnqueueRequest,
  type OwnerLookupRequest,
  type OwnerLookupResult,
  type RegisterNewRequest,
} from '../schema/arrival.schema'

type BroughtByInput = EnqueueRequest['broughtBy']

const MAX_CANDIDATES = 3
const MAX_PETS_SHOWN = 4
/** Surname tokens shorter than this («de», «la») say nothing about a family. */
const MIN_SURNAME_TOKEN = 3

function displayName(person: { firstNames: string; lastNames: string }) {
  return `${person.firstNames} ${person.lastNames}`.trim()
}

async function personCandidates(tx: Prisma.TransactionClient | typeof prisma, where: Prisma.PersonWhereInput) {
  const people = await tx.person.findMany({
    where: { ...where, deletedAt: null },
    take: MAX_CANDIDATES,
    include: {
      ownedPatients: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: MAX_PETS_SHOWN,
        select: { id: true, name: true, fileNumber: true },
      },
      _count: { select: { ownedPatients: { where: { deletedAt: null } } } },
    },
  })
  return people.map(
    (person): DuplicatePersonCandidate => ({
      id: person.id,
      displayName: displayName(person),
      phoneMasked: person.phone ? maskPhone(person.phone) : null,
      pets: person.ownedPatients,
      petCount: person._count.ownedPatients,
    }),
  )
}

/**
 * Likely the same pet: same name and species, and either the same owner or (new
 * owner) an owner sharing a surname. Exact on the normalized name on purpose: the
 * fuzzy search already helped the user look before getting here.
 */
async function patientCandidates(
  tx: Prisma.TransactionClient,
  pet: { name: string; species: PatientSpecies },
  owner: { id: string } | { lastNames: string },
) {
  const sameOwner = 'id' in owner
  const surnameTokens = sameOwner
    ? []
    : normalizeText(owner.lastNames)
        .split(' ')
        .filter((token) => token.length >= MIN_SURNAME_TOKEN)
  if (!sameOwner && surnameTokens.length === 0) return []

  const patients = await tx.patient.findMany({
    where: {
      deletedAt: null,
      nameNorm: normalizeText(pet.name),
      species: pet.species,
      ...(sameOwner
        ? { ownerId: owner.id }
        : { owner: { OR: surnameTokens.map((token) => ({ nameNorm: { contains: token } })) } }),
    },
    take: MAX_CANDIDATES,
    include: { owner: true },
  })
  return patients.map(
    (patient): DuplicatePatientCandidate => ({
      id: patient.id,
      name: patient.name,
      fileNumber: patient.fileNumber,
      species: patient.species,
      ownerName: displayName(patient.owner),
      ownerPhoneMasked: patient.owner.phone ? maskPhone(patient.owner.phone) : null,
    }),
  )
}

async function resolveBroughtBy(
  tx: AuditTx,
  ctx: AuditContext,
  broughtBy: BroughtByInput,
  ownerId: string,
): Promise<string> {
  if (!broughtBy) return ownerId
  if ('personId' in broughtBy) {
    const person = await tx.person.findFirst({ where: { id: broughtBy.personId, deletedAt: null } })
    if (!person) throw new DomainError(ERROR_CODE.NOT_FOUND, { field: 'broughtBy' })
    return person.id
  }
  const person = await personService.create(tx, ctx, broughtBy.newPerson)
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
  /** Owners already on file with this phone or DUI (exact, canonical); invalid values match nobody. */
  async lookupOwner(input: OwnerLookupRequest): Promise<OwnerLookupResult> {
    const phone = input.phone ? canonicalPhone(input.phone) : null
    const dui = input.dui ? canonicalDui(input.dui) : null
    const [byDui, byPhone] = await Promise.all([
      dui ? personCandidates(prisma, { dui }).then(([person]) => person ?? null) : null,
      phone ? personCandidates(prisma, { phone }) : [],
    ])
    return { byDui, byPhone }
  },

  /** «Agregar a la cola» for a patient already on file. */
  async registerArrival(raw: EnqueueRequest, ctx: AuditContext, now: Date = new Date()): Promise<ArrivalResult> {
    const input = enqueueRequestSchema.parse(raw)
    return runAudited(async (tx) => {
      const replay = await replayIfProcessed(tx, input.clientRequestId, input.patientId)
      if (replay) return { entry: toEntryView(replay), replayed: true }

      const patient = await tx.patient.findFirst({ where: { id: input.patientId, deletedAt: null } })
      if (!patient) throw new DomainError(ERROR_CODE.PATIENT_DELETED)

      const entry = await enqueueInTransaction(
        tx,
        ctx,
        {
          patientId: patient.id,
          broughtById: await resolveBroughtBy(tx, ctx, input.broughtBy, patient.ownerId),
          clientRequestId: input.clientRequestId,
          reasons: input.reasons,
          note: input.note,
          isEmergency: input.isEmergency,
          allowDuplicate: input.allowDuplicate,
        },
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
  async registerNewPatient(raw: RegisterNewRequest, ctx: AuditContext, now: Date = new Date()): Promise<ArrivalResult> {
    const input = registerNewRequestSchema.parse(raw)
    const run = () =>
      runAudited(async (tx) => {
        const replay = await replayIfProcessed(tx, input.clientRequestId)
        if (replay) return { entry: toEntryView(replay, { isNewPatient: true }), replayed: true }

        // A DUI on file is the same person, always: hand the form who it is.
        if ('newPerson' in input.owner && input.owner.newPerson.dui) {
          const dui = canonicalDui(input.owner.newPerson.dui)
          if (dui) {
            const [existing] = await personCandidates(tx, { dui })
            if (existing) throw new DomainError(ERROR_CODE.DUI_TAKEN, { person: existing })
          }
        }

        if (!input.confirmNotDuplicate) {
          if ('newPerson' in input.owner && input.owner.newPerson.phone) {
            const phone = canonicalPhone(input.owner.newPerson.phone)
            const people = phone ? await personCandidates(tx, { phone }) : []
            if (people.length > 0) throw new DomainError(ERROR_CODE.POSSIBLE_DUPLICATE_PERSON, { candidates: people })
          }
          const patients = await patientCandidates(
            tx,
            { name: input.patient.name, species: input.patient.species },
            'personId' in input.owner ? { id: input.owner.personId } : { lastNames: input.owner.newPerson.lastNames },
          )
          if (patients.length > 0) throw new DomainError(ERROR_CODE.POSSIBLE_DUPLICATE_PATIENT, { candidates: patients })
        }

        let ownerId: string
        if ('personId' in input.owner) {
          const owner = await tx.person.findFirst({ where: { id: input.owner.personId, deletedAt: null } })
          if (!owner) throw new DomainError(ERROR_CODE.NOT_FOUND, { field: 'owner' })
          ownerId = owner.id
        } else {
          ownerId = (await personService.create(tx, ctx, input.owner.newPerson)).id
        }

        const { birth, ...patientFields } = input.patient
        const patient = await createPatient(
          tx,
          ctx,
          { ...patientFields, ...toBirthDate(birth, clinicToday(now)), ownerId },
          now,
        )

        const entry = await enqueueInTransaction(
          tx,
          ctx,
          {
            patientId: patient.id,
            broughtById: await resolveBroughtBy(tx, ctx, input.broughtBy, ownerId),
            clientRequestId: input.clientRequestId,
            reasons: input.reasons,
            note: input.note,
            isEmergency: input.isEmergency,
            allowDuplicate: true,
          },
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
