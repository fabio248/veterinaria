import 'server-only'

import { authConfigSchema, type IAuthConfig } from './schemas/auth.config'
import { databaseConfigSchema, type IDatabaseConfig } from './schemas/database.config'

/**
 * The only place that reads `process.env`. Each domain is validated at construction,
 * so a missing or malformed variable fails at boot instead of at first use.
 */
class EnvConfigService {
  private readonly database: IDatabaseConfig
  private readonly auth: IAuthConfig

  constructor() {
    this.database = databaseConfigSchema.parse({
      url: process.env.DATABASE_URL,
    })

    this.auth = authConfigSchema.parse({
      devStub: process.env.AUTH_DEV_STUB,
      vercelEnv: process.env.VERCEL_ENV,
    })
    if (this.auth.devStub && this.auth.vercelEnv === 'production') {
      throw new Error('AUTH_DEV_STUB must not be enabled in the production deployment')
    }
  }

  databaseConfig(): IDatabaseConfig {
    return this.database
  }

  authConfig(): IAuthConfig {
    return this.auth
  }
}

export const env = new EnvConfigService()
