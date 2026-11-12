import 'server-only'

import { databaseConfigSchema, type IDatabaseConfig } from './schemas/database.config'

/**
 * The only place that reads `process.env` for app configuration. Each domain is
 * validated at construction, so a missing or malformed variable fails at boot
 * instead of at first use. (Better Auth reads its own variables; see src/lib/auth.)
 */
class EnvConfigService {
  private readonly database: IDatabaseConfig

  constructor() {
    this.database = databaseConfigSchema.parse({
      url: process.env.DATABASE_URL,
    })
  }

  databaseConfig(): IDatabaseConfig {
    return this.database
  }
}

export const env = new EnvConfigService()
