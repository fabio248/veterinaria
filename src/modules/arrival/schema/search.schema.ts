import { z } from 'zod'

import type { PatientSex, PatientSpecies, QueueStatus } from '@/generated/prisma/enums'

/** Isomorphic: shared by the route handler and the search screen. */
export const searchRequestSchema = z.object({
  q: z.string().trim().min(1).max(80),
})

export type SearchRequest = z.infer<typeof searchRequestSchema>

/** Why a row showed up — always shown to the user. */
export const MATCH_FIELD = {
  FILE_NUMBER: 'fileNumber',
  PHONE: 'phone',
  DUI: 'dui',
  EMAIL: 'email',
  PET_NAME: 'petName',
  OWNER_NAME: 'ownerName',
  BROUGHT_BEFORE: 'broughtBefore',
} as const

export type MatchField = (typeof MATCH_FIELD)[keyof typeof MATCH_FIELD]

export type PersonSummary = {
  id: string
  displayName: string
  /** `••••-5512`, or null if no phone. */
  phoneMasked: string | null
  /** `········-4`, only when the DUI is what matched. */
  duiMasked: string | null
}

export type PatientHit = {
  id: string
  fileNumber: string
  name: string
  species: PatientSpecies
  speciesOther: string | null
  sex: PatientSex
  breed: string | null
  /** `YYYY-MM-DD`. */
  birthDate: string | null
  birthDateEstimated: boolean
  /** ISO timestamp of the latest visit. */
  lastVisitAt: string | null
  owner: PersonSummary
  matchedOn: MatchField[]
  /** Set when a past companion matched («Lo trajo antes: …»). */
  matchedPerson: { id: string; displayName: string } | null
  todayEntries: { id: string; turnNumber: number; status: QueueStatus }[]
}

/** A matching person none of whose pets matched («Nueva mascota para …»). */
export type PersonHit = PersonSummary & {
  matchedOn: MatchField[]
  petCount: number
}

export type SearchResult = {
  patients: PatientHit[]
  people: PersonHit[]
}
