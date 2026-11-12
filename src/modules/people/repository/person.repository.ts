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
}
