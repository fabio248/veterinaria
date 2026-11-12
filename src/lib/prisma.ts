import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Domain models are never hard-deleted: deactivate them instead
 * (`active = false` / `deletedAt`). Auth bookkeeping tables (sessions,
 * verifications) and the RBAC catalog are not listed and can be deleted.
 */
const NO_HARD_DELETE_MODELS = new Set<string>([
  "User",
  "Owner",
  "Patient",
  "Appointment",
  "MedicalRecord",
  "AuditLog",
]);

function assertDeletable(model: string) {
  if (NO_HARD_DELETE_MODELS.has(model)) {
    throw new Error(`${model} records are never hard-deleted; deactivate them instead.`);
  }
}

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter }).$extends({
    name: "no-hard-delete",
    query: {
      $allModels: {
        delete({ model, args, query }) {
          assertDeletable(model);
          return query(args);
        },
        deleteMany({ model, args, query }) {
          assertDeletable(model);
          return query(args);
        },
      },
    },
  });
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
