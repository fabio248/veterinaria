import 'server-only'

import { databaseConfigSchema, type IDatabaseConfig } from './schemas/database.config'
import { emailConfigSchema, type IEmailConfig } from './schemas/email.config'

/**
 * The only place that reads `process.env` for app configuration. Each domain is
 * validated at construction, so a missing or malformed variable fails at boot
 * instead of at first use. (Better Auth reads its own variables; see src/lib/auth.)
 */
class EnvConfigService {
  private readonly database: IDatabaseConfig
  private readonly email: IEmailConfig

  constructor() {
    this.database = databaseConfigSchema.parse({
      url: process.env.DATABASE_URL,
    })
    this.email = emailConfigSchema.parse({
      user: process.env.GMAIL_USER || undefined,
      appPassword: process.env.GMAIL_APP_PASSWORD || undefined,
      required: process.env.VERCEL_ENV === 'production',
    })
  }

  databaseConfig(): IDatabaseConfig {
    return this.database
  }

  emailConfig(): IEmailConfig {
    return this.email
  }
}

export const env = new EnvConfigService()
