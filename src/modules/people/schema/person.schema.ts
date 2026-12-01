import { z } from 'zod'

/**
 * Raw person input; the service canonicalizes DUI, phone and email. Last names may be
 * empty for a companion («quién lo trae hoy»); owners require them at the arrival boundary.
 */
export const createPersonSchema = z.object({
  firstNames: z.string().trim().min(1).max(80),
  lastNames: z.string().trim().max(80).default(''),
  dui: z.string().trim().max(12).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.email().max(120).optional(),
  address: z.string().trim().max(300).optional(),
})

export type CreatePersonInput = z.input<typeof createPersonSchema>
