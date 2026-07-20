import { prisma } from "@/lib/prisma";
import type { CreateOwnerInput, UpdateOwnerInput } from "../schema/owner.schema";

export const ownerRepository = {
  findMany() {
    return prisma.owner.findMany({ where: { deletedAt: null } });
  },

  findById(id: string) {
    return prisma.owner.findFirst({ where: { id, deletedAt: null } });
  },

  create(data: CreateOwnerInput) {
    return prisma.owner.create({ data });
  },

  update(id: string, data: UpdateOwnerInput) {
    return prisma.owner.update({ where: { id }, data });
  },

  softDelete(id: string) {
    return prisma.owner.update({ where: { id }, data: { deletedAt: new Date() } });
  },
};
