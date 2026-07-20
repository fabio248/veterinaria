import { prisma } from "@/lib/prisma";
import type { CreatePatientInput, UpdatePatientInput } from "../schema/patient.schema";

export const patientRepository = {
  findMany(ownerId?: string) {
    return prisma.patient.findMany({
      where: { deletedAt: null, ...(ownerId ? { ownerId } : {}) },
      include: { owner: true },
    });
  },

  findById(id: string) {
    return prisma.patient.findFirst({
      where: { id, deletedAt: null },
      include: { owner: true },
    });
  },

  create(data: CreatePatientInput) {
    return prisma.patient.create({ data });
  },

  update(id: string, data: UpdatePatientInput) {
    return prisma.patient.update({ where: { id }, data });
  },

  softDelete(id: string) {
    return prisma.patient.update({ where: { id }, data: { deletedAt: new Date() } });
  },
};
