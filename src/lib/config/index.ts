import 'server-only'

import { databaseConfigSchema, type IDatabaseConfig } from './schemas/database.config'
import { emailConfigSchema, type IEmailConfig } from './schemas/email.config'
import { unsplashConfigSchema, type IUnsplashConfig } from './schemas/unsplash.config'

/**
 * The only place that reads `process.env` for app configuration. Each domain is
 * validated at construction, so a missing or malformed variable fails at boot
 * instead of at first use. (Better Auth reads its own variables; see src/lib/auth.)
 */
class EnvConfigService {
  private readonly database: IDatabaseConfig
  private readonly email: IEmailConfig
  private readonly unsplash: IUnsplashConfig

  constructor() {
    this.database = databaseConfigSchema.parse({
      url: process.env.DATABASE_URL,
    })
    this.email = emailConfigSchema.parse({
      user: process.env.GMAIL_USER || undefined,
      appPassword: process.env.GMAIL_APP_PASSWORD || undefined,
      required: process.env.VERCEL_ENV === 'production',
    })
    this.unsplash = unsplashConfigSchema.parse({
      accessKey: process.env.UNSPLASH_ACCESS_KEY || undefined,
    })
  }

  databaseConfig(): IDatabaseConfig {
    return this.database
  }

  emailConfig(): IEmailConfig {
    return this.email
  }

  unsplashConfig(): IUnsplashConfig {
    return this.unsplash
  }
}

export const env = new EnvConfigService()
