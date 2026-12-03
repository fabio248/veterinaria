import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

type Db = Prisma.TransactionClient | typeof prisma

/** Reads only: writes go through the audited helpers (src/lib/audit). */
export const personRepository = {
  /** Includes soft-deleted rows: the DUI stays unique for life. */
  findByDui(db: Db, dui: string) {
    return db.person.findUnique({ where: { dui } })
  },

  /** Phone digits by person id (printed reports). Soft-deleted rows included: an owner on today's queue is still shown. */
  async phonesById(db: Db, ids: string[]): Promise<Map<string, string | null>> {
    if (ids.length === 0) return new Map()
    const rows = await db.person.findMany({ where: { id: { in: ids } }, select: { id: true, phone: true } })
    return new Map(rows.map((row) => [row.id, row.phone]))
  },
}
