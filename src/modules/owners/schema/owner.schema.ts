import { z } from "zod";

export const createOwnerSchema = z.object({
  fullName: z.string().min(1).max(200),
  email: z.string().email(),
  phone: z.string().min(1).max(30),
  address: z.string().max(300).optional(),
});

export const updateOwnerSchema = createOwnerSchema.partial();

export type CreateOwnerInput = z.infer<typeof createOwnerSchema>;
export type UpdateOwnerInput = z.infer<typeof updateOwnerSchema>;
