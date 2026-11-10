import { z } from 'zod'

/** Raw person input; the service canonicalizes DUI, phone and email. */
export const createPersonSchema = z.object({
  firstNames: z.string().trim().min(1).max(80),
  lastNames: z.string().trim().min(1).max(80),
  dui: z.string().trim().max(12).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.email().max(120).optional(),
  address: z.string().trim().max(300).optional(),
})

export type CreatePersonInput = z.infer<typeof createPersonSchema>
