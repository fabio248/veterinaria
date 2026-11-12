import 'server-only'

import { Prisma } from '@/generated/prisma/client'
import { prisma, transaction } from '@/lib/prisma'
import { dateOnly } from '@/lib/time/clinic-date'

/**
 * Minimum pg_trgm word similarity for a name token to count as a match. Tuned for
 * 2–8 character fragments typed on a phone: 0.45 let «roberto» match «alberto» (0.5), while
 * «martines» → «martinez» (0.78) and «chel» → «chelita» (0.8) clear it easily.
 * Revisit against the clinic's real names.
 */
const WORD_SIMILARITY_THRESHOLD = 0.55

export type TextMatchRow = {
  patient_id: string
  score: number
  hit_pet: boolean
  hit_owner: boolean
  hit_brought: boolean
}

export type PersonMatchRow = { id: string }

function anyTokenMatches(column: Prisma.Sql, tokens: string[]) {
  return Prisma.join(
    tokens.map((token) => Prisma.sql`${token} <% ${column}`),
    ' OR ',
  )
}

export const searchRepository = {
  /**
   * Ranked name search. Each token takes its best match in the pet's name, the
   * owner's name or a past companion's name; a pet + person combo gets a bonus, so
   * «chelita martinez» puts the Martínez family's Chelita on top.
   */
  async searchByText(tokens: string[], limit: number) {
    return transaction(async (tx) => {
      // SET LOCAL can't take bind parameters; the value is a constant.
      await tx.$executeRawUnsafe(`SET LOCAL pg_trgm.word_similarity_threshold = ${WORD_SIMILARITY_THRESHOLD}`)

      // Sequential: one transaction = one connection, which can't run queries in parallel.
      const patients = await tx.$queryRaw<TextMatchRow[]>`
          WITH tokens AS (SELECT unnest(${tokens}::text[]) AS t),
          per_c AS (
            SELECT id FROM people
            WHERE "deletedAt" IS NULL AND (${anyTokenMatches(Prisma.sql`"nameNorm"`, tokens)})
          ),
          cand AS (
            SELECT id AS patient_id FROM patients
            WHERE "deletedAt" IS NULL AND (${anyTokenMatches(Prisma.sql`"nameNorm"`, tokens)})
            UNION
            SELECT p.id FROM patients p JOIN per_c ON p."ownerId" = per_c.id WHERE p."deletedAt" IS NULL
            UNION
            SELECT q."patientId" FROM queue_entries q JOIN per_c ON q."broughtById" = per_c.id
          ),
          scored AS (
            SELECT c.patient_id,
                   avg(best.s) AS token_score,
                   bool_or(best.src = 'pet' AND best.s >= ${WORD_SIMILARITY_THRESHOLD}) AS hit_pet,
                   bool_or(best.src = 'owner' AND best.s >= ${WORD_SIMILARITY_THRESHOLD}) AS hit_owner,
                   bool_or(best.src = 'brought' AND best.s >= ${WORD_SIMILARITY_THRESHOLD}) AS hit_brought,
                   bool_or(pt."nameNorm" LIKE tok.t || '%') AS pet_prefix
            FROM cand c
            JOIN patients pt ON pt.id = c.patient_id AND pt."deletedAt" IS NULL
            CROSS JOIN tokens tok
            CROSS JOIN LATERAL (
              SELECT s, src FROM (
                SELECT word_similarity(tok.t, pt."nameNorm") AS s, 'pet' AS src
                UNION ALL
                SELECT word_similarity(tok.t, o."nameNorm"), 'owner'
                FROM people o WHERE o.id = pt."ownerId"
                UNION ALL
                SELECT word_similarity(tok.t, b."nameNorm"), 'brought'
                FROM people b
                WHERE b."deletedAt" IS NULL AND b.id <> pt."ownerId"
                  AND b.id IN (SELECT q."broughtById" FROM queue_entries q WHERE q."patientId" = pt.id)
              ) x
              ORDER BY s DESC
              LIMIT 1
            ) best
            GROUP BY c.patient_id
          )
          SELECT patient_id,
                 (token_score
                   + CASE WHEN hit_pet AND (hit_owner OR hit_brought) THEN 0.25 ELSE 0 END
                   + CASE WHEN pet_prefix THEN 0.10 ELSE 0 END)::float8 AS score,
                 hit_pet, hit_owner, hit_brought
          FROM scored
          WHERE hit_pet OR hit_owner OR hit_brought
          ORDER BY score DESC
          LIMIT ${limit}`
      const people = await tx.$queryRaw<PersonMatchRow[]>`
          SELECT id FROM people
          WHERE "deletedAt" IS NULL AND (${anyTokenMatches(Prisma.sql`"nameNorm"`, tokens)})
          ORDER BY (SELECT max(word_similarity(t, "nameNorm")) FROM unnest(${tokens}::text[]) AS t) DESC
          LIMIT ${limit}`
      return { patients, people }
    })
  },

  findPatientByFileNumber(fileNumber: string) {
    return prisma.patient.findFirst({ where: { fileNumber, deletedAt: null }, select: { id: true } })
  },

  findPeople(where: Prisma.PersonWhereInput, limit: number) {
    return prisma.person.findMany({
      where: { ...where, deletedAt: null },
      select: { id: true },
      take: limit,
    })
  },

  findPatientsOwnedBy(personIds: string[], limit: number) {
    return prisma.patient.findMany({
      where: { ownerId: { in: personIds }, deletedAt: null },
      select: { id: true, ownerId: true },
      take: limit,
    })
  },

  /** Everything a result row shows, for the ranked ids. */
  hydratePatients(ids: string[], clinicDate: string) {
    return prisma.patient.findMany({
      where: { id: { in: ids }, deletedAt: null },
      include: {
        owner: true,
        visits: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
        queueEntries: {
          where: { clinicDay: { date: dateOnly(clinicDate) } },
          orderBy: { turnNumber: 'asc' },
          select: { id: true, turnNumber: true, status: true, broughtBy: true },
        },
      },
    })
  },

  /** Past companions (other than the owner) of each patient, for «Lo trajo antes». */
  findCompanions(patientIds: string[]) {
    return prisma.queueEntry.findMany({
      where: { patientId: { in: patientIds } },
      distinct: ['patientId', 'broughtById'],
      select: { patientId: true, broughtBy: true },
    })
  },

  hydratePeople(ids: string[]) {
    return prisma.person.findMany({
      where: { id: { in: ids }, deletedAt: null },
      include: { _count: { select: { ownedPatients: { where: { deletedAt: null } } } } },
    })
  },
}
