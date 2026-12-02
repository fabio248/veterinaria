import { z } from 'zod'

import { PatientSex, PatientSpecies } from '@/generated/prisma/enums'
import { AGE_LIMITS, AGE_UNIT } from '@/modules/patients/age'
import { createPersonSchema } from '@/modules/people/schema/person.schema'
import { visitFieldsSchema } from '@/modules/queue/schema/queue.schema'

import { BIRTH_KIND } from '../constants'

/** Isomorphic request schemas for registering arrivals. */

const companionSchema = createPersonSchema.pick({ firstNames: true, lastNames: true, phone: true })

const ownerSchema = createPersonSchema
  .pick({ firstNames: true, lastNames: true, phone: true, dui: true })
  .extend({ lastNames: z.string().trim().min(1).max(80) })

/** Omitted = the owner brought it. */
const broughtBySchema = z
  .union([z.object({ personId: z.uuid() }), z.object({ newPerson: companionSchema })])
  .optional()

export { BIRTH_KIND }

const birthSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(BIRTH_KIND.DATE), date: z.iso.date() }),
  z.object({
    kind: z.literal(BIRTH_KIND.APPROX),
    value: z.int().min(1).max(AGE_LIMITS[AGE_UNIT.YEARS]),
    unit: z.enum(AGE_UNIT),
  }).refine((birth) => birth.value <= AGE_LIMITS[birth.unit], { path: ['value'] }),
  z.object({ kind: z.literal(BIRTH_KIND.UNDER_ONE_MONTH) }),
])

export type BirthInput = z.infer<typeof birthSchema>

export const enqueueRequestSchema = visitFieldsSchema.extend({
  patientId: z.uuid(),
  broughtBy: broughtBySchema,
  allowDuplicate: z.boolean().default(false),
})

export type EnqueueRequest = z.input<typeof enqueueRequestSchema>

export const registerNewRequestSchema = visitFieldsSchema.extend({
  owner: z.union([z.object({ personId: z.uuid() }), z.object({ newPerson: ownerSchema })]),
  patient: z.object({
    /** null = auto `YYYY-n`. */
    fileNumber: z.string().max(40).nullable(),
    name: z.string().trim().min(1).max(60),
    species: z.enum(PatientSpecies),
    speciesOther: z.string().trim().max(40).optional(),
    sex: z.enum(PatientSex),
    breed: z.string().trim().max(60).optional(),
    birth: birthSchema.optional(),
  }),
  broughtBy: broughtBySchema,
  /** The user saw the possible duplicates and says this is someone/something new. */
  confirmNotDuplicate: z.boolean().default(false),
})

export type RegisterNewRequest = z.input<typeof registerNewRequestSchema>

/** `details` of POSSIBLE_DUPLICATE_PERSON / DUI_TAKEN. */
/**
 * «¿Ya está registrado?» while typing the owner in «Nuevo paciente». Exact matches only
 * (canonical phone or DUI), so typing never lists strangers. POST: the values are PII.
 */
export const ownerLookupSchema = z
  .object({
    phone: z.string().trim().max(20).optional(),
    dui: z.string().trim().max(12).optional(),
  })
  .refine((value) => value.phone || value.dui, { message: 'phone or dui is required' })

export type OwnerLookupRequest = z.infer<typeof ownerLookupSchema>

export type OwnerLookupResult = {
  /** A DUI is unique: at most one person, and it's always them. */
  byDui: DuplicatePersonCandidate | null
  /** A phone can be shared (a family number): may be more than one person. */
  byPhone: DuplicatePersonCandidate[]
}

export type DuplicatePersonCandidate = {
  id: string
  displayName: string
  phoneMasked: string | null
  /** The first few pets, newest first. */
  pets: { id: string; name: string; fileNumber: string }[]
  petCount: number
}

/** `details` of POSSIBLE_DUPLICATE_PATIENT. */
export type DuplicatePatientCandidate = {
  id: string
  name: string
  fileNumber: string
  species: PatientSpecies
  ownerName: string
  ownerPhoneMasked: string | null
}
