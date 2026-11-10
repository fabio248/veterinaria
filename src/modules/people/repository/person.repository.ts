import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

type Db = Prisma.TransactionClient | typeof prisma

export const personRepository = {
  create(db: Db, data: Prisma.PersonUncheckedCreateInput) {
    return db.person.create({ data })
  },

  /** Includes soft-deleted rows: the DUI stays unique for life. */
  findByDui(db: Db, dui: string) {
    return db.person.findUnique({ where: { dui } })
  },
}
