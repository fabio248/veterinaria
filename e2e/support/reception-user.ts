import { randomUUID } from 'node:crypto'

import { hashPassword } from 'better-auth/crypto'
import { Client } from 'pg'

import 'dotenv/config'

/**
 * A recepción-like user for the e2e database: `queue:manage` and `patients:read`, no consultation
 * permissions. No such role is seeded (only admin and médico veterinario), so the spec creates it,
 * idempotently, the way prisma/seed.ts creates the dev users. Only ever against the e2e database
 * the suite runs on (DATABASE_URL), never a review or development one by design of the run.
 */
export const RECEPTION = { email: 'recepcion-e2e@example.invalid', password: 'recepcion-e2e-clave' }

const ROLE_KEY = 'e2e_recepcion'
const PERMISSIONS = ['queue:manage', 'patients:read']

export async function ensureReceptionUser() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required to create the e2e recepción user')
  const client = new Client({ connectionString: url.split('?')[0] })
  await client.connect()
  try {
    await client.query('BEGIN')
    const role = await client.query<{ id: string }>(
      `INSERT INTO "roles" ("id", "key", "name", "description", "updatedAt") VALUES ($1, $2, 'Recepción (e2e)', 'Solo para pruebas e2e', now())
       ON CONFLICT ("key") DO UPDATE SET "name" = EXCLUDED."name" RETURNING "id"`,
      [randomUUID(), ROLE_KEY],
    )
    const roleId = role.rows[0].id
    await client.query(
      `INSERT INTO "role_permissions" ("roleId", "permissionId")
       SELECT $1, "id" FROM "permissions" WHERE "key" = ANY($2) ON CONFLICT DO NOTHING`,
      [roleId, PERMISSIONS],
    )
    const user = await client.query<{ id: string }>(
      `INSERT INTO "users" ("id", "name", "email", "roleId", "updatedAt") VALUES ($1, 'Recepción E2E', $2, $3, now())
       ON CONFLICT ("email") DO UPDATE SET "roleId" = EXCLUDED."roleId" RETURNING "id"`,
      [randomUUID(), RECEPTION.email, roleId],
    )
    const userId = user.rows[0].id
    const account = await client.query(`SELECT 1 FROM "accounts" WHERE "userId" = $1 AND "providerId" = 'credential'`, [userId])
    if (account.rowCount === 0) {
      await client.query(
        `INSERT INTO "accounts" ("id", "accountId", "providerId", "password", "userId", "updatedAt") VALUES ($1, $2, 'credential', $3, $2, now())`,
        [randomUUID(), userId, await hashPassword(RECEPTION.password)],
      )
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}
