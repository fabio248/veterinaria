import { z } from "zod";

export const patientSpeciesSchema = z.enum(["DOG", "CAT", "BIRD", "RABBIT", "OTHER"]);

export const createPatientSchema = z.object({
  name: z.string().min(1).max(120),
  species: patientSpeciesSchema,
  breed: z.string().max(120).optional(),
  birthDate: z.coerce.date().optional(),
  sex: z.string().max(20).optional(),
  weightKg: z.number().positive().optional(),
  photoUrl: z.string().url().optional(),
  ownerId: z.string().uuid(),
});

export const updatePatientSchema = createPatientSchema.partial().omit({ ownerId: true });

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
