import { z } from 'zod'

export const authConfigSchema = z.object({
  /** Sign every request in as a fixed dev user. Temporary, until the auth module lands. */
  devStub: z.stringbool().default(false),
  /**
   * Allow the dev stub on Vercel preview deployments (demos). Only with Vercel
   * deployment protection on: otherwise anyone with the URL is signed in.
   */
  devStubAllowPreview: z.stringbool().default(false),
  /** Vercel's deployment environment (`production` | `preview` | `development`), if any. */
  vercelEnv: z.string().optional(),
})

export type IAuthConfig = z.infer<typeof authConfigSchema>
