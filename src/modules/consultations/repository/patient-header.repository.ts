import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Minimal patient identification for the clinical screens. Read-only access
 * to the patients table, deactivated patients included: their clinical
 * history stays readable, and the patients module's repository hides them
 * (findById filters deletedAt), so it can't be reused here.
 *
 * Deliberately excluded: owner data (contact details), birth date, weight and
 * photo. The header only identifies the animal and its state.
 */
export const patientHeaderSelect = {
  id: true,
  name: true,
  species: true,
  breed: true,
  deletedAt: true,
} satisfies Prisma.PatientSelect;

export type PatientHeaderRow = Prisma.PatientGetPayload<{ select: typeof patientHeaderSelect }>;

export const patientHeaderRepository = {
  findById(patientId: string): Promise<PatientHeaderRow | null> {
    return prisma.patient.findUnique({ where: { id: patientId }, select: patientHeaderSelect });
  },
};
