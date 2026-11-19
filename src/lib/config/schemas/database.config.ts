import { z } from 'zod'

export const databaseConfigSchema = z.object({
  /** Pooled connection used by the app at runtime (Neon: the `-pooler` host). */
  url: z.url(),
})

export type IDatabaseConfig = z.infer<typeof databaseConfigSchema>
