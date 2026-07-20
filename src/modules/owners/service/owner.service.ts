import { ownerRepository } from "../repository/owner.repository";
import type { CreateOwnerInput, UpdateOwnerInput } from "../schema/owner.schema";

export class OwnerNotFoundError extends Error {
  constructor(id: string) {
    super(`Owner ${id} not found`);
  }
}

export const ownerService = {
  list() {
    return ownerRepository.findMany();
  },

  async get(id: string) {
    const owner = await ownerRepository.findById(id);
    if (!owner) throw new OwnerNotFoundError(id);
    return owner;
  },

  create(input: CreateOwnerInput) {
    return ownerRepository.create(input);
  },

  async update(id: string, input: UpdateOwnerInput) {
    await this.get(id);
    return ownerRepository.update(id, input);
  },

  async remove(id: string) {
    await this.get(id);
    return ownerRepository.softDelete(id);
  },
};
