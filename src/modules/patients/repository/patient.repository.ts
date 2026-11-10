import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

type Db = Prisma.TransactionClient | typeof prisma

export const patientRepository = {
  create(db: Db, data: Prisma.PatientUncheckedCreateInput) {
    return db.patient.create({ data })
  },

  /** Includes soft-deleted patients: their numbers are retired, never reused. */
  async fileNumberExists(db: Db, canonical: string): Promise<boolean> {
    const found = await db.patient.findUnique({ where: { fileNumber: canonical }, select: { id: true } })
    return found !== null
  },
}

export const fileNumberCounterRepository = {
  /** Bumps (or creates) the year's counter; the row lock serializes concurrent allocations. */
  async increment(db: Db, year: number): Promise<number> {
    const rows = await db.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO file_number_counters (year, "lastValue") VALUES (${year}, 1)
      ON CONFLICT (year) DO UPDATE SET "lastValue" = file_number_counters."lastValue" + 1
      RETURNING "lastValue"`
    return rows[0].lastValue
  },

  async current(db: Db, year: number): Promise<number> {
    const counter = await db.fileNumberCounter.findUnique({ where: { year } })
    return counter?.lastValue ?? 0
  },
}
