import { z } from 'zod'

import { PatientSex, PatientSpecies } from '@/generated/prisma/enums'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const createPatientSchema = z.object({
  /** null = auto-assign the next `YYYY-n`; a string = hand-typed (e.g. a paper expediente). */
  fileNumber: z.string().max(40).nullable(),
  name: z.string().trim().min(1).max(60),
  species: z.enum(PatientSpecies),
  speciesOther: z.string().trim().max(40).optional(),
  sex: z.enum(PatientSex).default(PatientSex.UNKNOWN),
  breed: z.string().trim().max(60).optional(),
  /** `YYYY-MM-DD`. */
  birthDate: z.string().regex(ISO_DATE).optional(),
  birthDateEstimated: z.boolean().default(false),
  weightKg: z.number().positive().max(200).optional(),
  ownerId: z.uuid(),
})

export type CreatePatientInput = z.input<typeof createPatientSchema>
