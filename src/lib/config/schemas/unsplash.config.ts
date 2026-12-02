import { z } from 'zod'

/**
 * Unsplash API access key (https://unsplash.com/oauth/applications), used for the random photo on
 * the login page. Optional everywhere: without it the login page shows the bundled clinic photo.
 */
export const unsplashConfigSchema = z
  .object({
    accessKey: z.string().trim().min(1).optional(),
  })
  .transform(({ accessKey }) => (accessKey ? ({ enabled: true, accessKey } as const) : ({ enabled: false } as const)))

export type IUnsplashConfig = z.output<typeof unsplashConfigSchema>
