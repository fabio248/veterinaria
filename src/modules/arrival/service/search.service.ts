import 'server-only'

import type { Person } from '@/generated/prisma/client'
import { normalizeText } from '@/lib/text/normalize'
import { clinicToday } from '@/lib/time/clinic-date'
import { maskDui } from '@/modules/people/dui'
import { maskPhone } from '@/modules/people/phone'

import { classifyQuery } from '../classify-query'
import { searchRepository } from '../repository/search.repository'
import {
  MATCH_FIELD,
  type MatchField,
  type PatientHit,
  type PersonHit,
  type PersonSummary,
  type SearchResult,
} from '../schema/search.schema'

export const MAX_PATIENT_HITS = 15
export const MAX_PERSON_HITS = 5

/** Exact matches outrank any fuzzy name score (which tops out around 1.35). */
const EXACT_SCORE = 2

type Candidate = { score: number; matchedOn: Set<MatchField> }

function displayName(person: Pick<Person, 'firstNames' | 'lastNames'>) {
  return `${person.firstNames} ${person.lastNames}`
}

function summarize(person: Person, duiMatched: boolean): PersonSummary {
  return {
    id: person.id,
    displayName: displayName(person),
    phoneMasked: person.phone ? maskPhone(person.phone) : null,
    duiMasked: duiMatched && person.dui ? maskDui(person.dui) : null,
  }
}

function toIsoDate(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : null
}

export const searchService = {
  async search(rawQuery: string, now: Date = new Date()): Promise<SearchResult> {
    const query = classifyQuery(rawQuery)
    const patients = new Map<string, Candidate>()
    const people = new Map<string, Set<MatchField>>()

    const addPatient = (id: string, score: number, field: MatchField) => {
      const candidate = patients.get(id) ?? { score: 0, matchedOn: new Set<MatchField>() }
      candidate.score = Math.max(candidate.score, score)
      candidate.matchedOn.add(field)
      patients.set(id, candidate)
    }
    const addPerson = (id: string, field: MatchField) => {
      people.set(id, (people.get(id) ?? new Set<MatchField>()).add(field))
    }

    // Structured lookups: every interpretation that fits runs, in parallel.
    const personLookups: { field: MatchField; where: Parameters<typeof searchRepository.findPeople>[0] }[] = []
    if (query.dui) personLookups.push({ field: MATCH_FIELD.DUI, where: { dui: query.dui } })
    if (query.phone) personLookups.push({ field: MATCH_FIELD.PHONE, where: { phone: query.phone } })
    else if (query.phonePartial) {
      personLookups.push({ field: MATCH_FIELD.PHONE, where: { phone: { contains: query.phonePartial } } })
    }
    if (query.email) personLookups.push({ field: MATCH_FIELD.EMAIL, where: { email: { startsWith: query.email } } })

    const [byFileNumber, personResults, textResults] = await Promise.all([
      query.fileNumber ? searchRepository.findPatientByFileNumber(query.fileNumber) : null,
      Promise.all(personLookups.map((lookup) => searchRepository.findPeople(lookup.where, MAX_PATIENT_HITS))),
      query.textTokens.length > 0 ? searchRepository.searchByText(query.textTokens, MAX_PATIENT_HITS) : null,
    ])

    if (byFileNumber) addPatient(byFileNumber.id, EXACT_SCORE, MATCH_FIELD.FILE_NUMBER)

    personLookups.forEach((lookup, index) => {
      for (const person of personResults[index]) addPerson(person.id, lookup.field)
    })
    if (people.size > 0) {
      const owned = await searchRepository.findPatientsOwnedBy([...people.keys()], MAX_PATIENT_HITS)
      for (const patient of owned) {
        for (const field of people.get(patient.ownerId) ?? []) addPatient(patient.id, EXACT_SCORE, field)
      }
    }

    if (textResults) {
      for (const row of textResults.patients) {
        if (row.hit_pet) addPatient(row.patient_id, row.score, MATCH_FIELD.PET_NAME)
        if (row.hit_owner) addPatient(row.patient_id, row.score, MATCH_FIELD.OWNER_NAME)
        if (row.hit_brought) addPatient(row.patient_id, row.score, MATCH_FIELD.BROUGHT_BEFORE)
      }
      for (const person of textResults.people) addPerson(person.id, MATCH_FIELD.OWNER_NAME)
    }

    const rankedIds = [...patients.entries()]
      .sort(([, a], [, b]) => b.score - a.score)
      .slice(0, MAX_PATIENT_HITS)
      .map(([id]) => id)

    const [hydrated, companions] = await Promise.all([
      rankedIds.length > 0 ? searchRepository.hydratePatients(rankedIds, clinicToday(now)) : [],
      textResults && rankedIds.length > 0 ? searchRepository.findCompanions(rankedIds) : [],
    ])
    const byId = new Map(hydrated.map((patient) => [patient.id, patient]))

    const patientHits: PatientHit[] = rankedIds.flatMap((id) => {
      const patient = byId.get(id)
      const candidate = patients.get(id)
      if (!patient || !candidate) return []

      let matchedPerson: PatientHit['matchedPerson'] = null
      if (candidate.matchedOn.has(MATCH_FIELD.BROUGHT_BEFORE)) {
        const companion = companions
          .filter((c) => c.patientId === id && c.broughtBy.id !== patient.ownerId)
          .find((c) => query.textTokens.some((token) => normalizeText(displayName(c.broughtBy)).includes(token)))
        if (companion) matchedPerson = { id: companion.broughtBy.id, displayName: displayName(companion.broughtBy) }
      }

      return [
        {
          id: patient.id,
          fileNumber: patient.fileNumber,
          name: patient.name,
          species: patient.species,
          speciesOther: patient.speciesOther,
          sex: patient.sex,
          breed: patient.breed,
          birthDate: toIsoDate(patient.birthDate),
          birthDateEstimated: patient.birthDateEstimated,
          lastVisitAt: patient.visits[0]?.createdAt.toISOString() ?? null,
          owner: summarize(patient.owner, candidate.matchedOn.has(MATCH_FIELD.DUI)),
          matchedOn: [...candidate.matchedOn],
          matchedPerson,
          todayEntries: patient.queueEntries.map((entry) => ({
            id: entry.id,
            turnNumber: entry.turnNumber,
            status: entry.status,
          })),
        },
      ]
    })

    // People who matched but none of whose pets are in the results: «Nueva mascota para …».
    const shownOwners = new Set(hydrated.map((patient) => patient.ownerId))
    const personIds = [...people.keys()].filter((id) => !shownOwners.has(id)).slice(0, MAX_PERSON_HITS)
    const personRows = personIds.length > 0 ? await searchRepository.hydratePeople(personIds) : []
    const personHits: PersonHit[] = personRows.map((person) => {
      const matchedOn = people.get(person.id) ?? new Set<MatchField>()
      return {
        ...summarize(person, matchedOn.has(MATCH_FIELD.DUI)),
        matchedOn: [...matchedOn],
        petCount: person._count.ownedPatients,
      }
    })

    return { patients: patientHits, people: personHits }
  },
}
