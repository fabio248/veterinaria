import { z } from 'zod'

/**
 * Outgoing email (invites and password links) through a Gmail account and an app password.
 * Without both variables, emails are written to the server log instead of sent, which is
 * what local dev and previews use. Production requires them.
 */
export const emailConfigSchema = z
  .object({
    user: z.email('GMAIL_USER must be an email address.').optional(),
    /** Google shows it as four groups of four letters; the spaces are dropped. */
    appPassword: z
      .string()
      .transform((value) => value.replace(/\s+/g, ''))
      .pipe(z.string().length(16, 'GMAIL_APP_PASSWORD must be the 16-letter app password.'))
      .optional(),
    required: z.boolean(),
  })
  .transform(({ user, appPassword, required }, ctx) => {
    if (user && appPassword) return { transport: 'gmail', user, appPassword } as const
    if (user || appPassword || required) {
      ctx.addIssue({
        code: 'custom',
        message: required
          ? 'GMAIL_USER and GMAIL_APP_PASSWORD are required in production.'
          : 'Set both GMAIL_USER and GMAIL_APP_PASSWORD, or neither.',
      })
      return z.NEVER
    }
    return { transport: 'log' } as const
  })

export type IEmailConfig = z.output<typeof emailConfigSchema>
