import { z } from 'zod'

export const authConfigSchema = z.object({
  /** Sign every request in as a fixed dev user. Temporary, until the auth module lands. */
  devStub: z.stringbool().default(false),
  /** Vercel's deployment environment (`production` | `preview` | `development`), if any. */
  vercelEnv: z.string().optional(),
})

export type IAuthConfig = z.infer<typeof authConfigSchema>
