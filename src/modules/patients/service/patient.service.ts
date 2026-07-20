import { ownerService } from "@/modules/owners/service/owner.service";
import { patientRepository } from "../repository/patient.repository";
import type { CreatePatientInput, UpdatePatientInput } from "../schema/patient.schema";

export class PatientNotFoundError extends Error {
  constructor(id: string) {
    super(`Patient ${id} not found`);
  }
}

export const patientService = {
  list(ownerId?: string) {
    return patientRepository.findMany(ownerId);
  },

  async get(id: string) {
    const patient = await patientRepository.findById(id);
    if (!patient) throw new PatientNotFoundError(id);
    return patient;
  },

  async create(input: CreatePatientInput) {
    await ownerService.get(input.ownerId);
    return patientRepository.create(input);
  },

  async update(id: string, input: UpdatePatientInput) {
    await this.get(id);
    return patientRepository.update(id, input);
  },

  async remove(id: string) {
    await this.get(id);
    return patientRepository.softDelete(id);
  },
};
