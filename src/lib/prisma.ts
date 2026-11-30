import 'server-only'

import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient, type Prisma } from '@/generated/prisma/client'
import { env } from '@/lib/config'

/**
 * Domain models are never hard-deleted: deactivate them instead
 * (`active = false` / `deletedAt`). Auth bookkeeping tables (sessions,
 * verifications) and the RBAC catalog are not listed and can be deleted.
 */
const NO_HARD_DELETE_MODELS = new Set<string>([
  'User',
  'Person',
  'Patient',
  'ClinicDay',
  'QueueEntry',
  'Visit',
  'Appointment',
  'MedicalRecord',
  'Consultation',
  'FormDefinition',
  'FormVersion',
  'FormFieldKey',
  'AuditLog',
])

function assertDeletable(model: string) {
  if (NO_HARD_DELETE_MODELS.has(model)) {
    throw new Error(`${model} records are never hard-deleted; deactivate them instead.`)
  }
}

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: env.databaseConfig().url })
  return new PrismaClient({
    adapter,
    // Neon cold starts can exceed Prisma's 2 s / 5 s defaults.
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  }).$extends({
    name: 'no-hard-delete',
    query: {
      $allModels: {
        delete({ model, args, query }) {
          assertDeletable(model)
          return query(args)
        },
        deleteMany({ model, args, query }) {
          assertDeletable(model)
          return query(args)
        },
      },
    },
  })
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

/**
 * Interactive transaction typed as the plain `Prisma.TransactionClient`, for reads
 * that need one connection (e.g. `SET LOCAL` before a search). Writes use
 * `runAudited` (src/lib/audit) so they reach the bitácora.
 */
export function transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction((tx) => fn(tx as unknown as Prisma.TransactionClient))
}
