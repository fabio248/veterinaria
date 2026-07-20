# Env Config Service

All env-var access in this project goes through `EnvConfigService`
(`src/lib/config/index.ts`), exported as the singleton `env`. Each domain has
a Zod schema under `src/lib/config/schemas/<domain>.config.ts`, validated at
construction time — so missing or malformed env vars fail loudly at server
boot instead of crashing the first request that needs them.

This service does not exist yet — create it the first time a second env var
is introduced (the initial `DATABASE_URL` read in `src/lib/prisma.ts` predates
this standard and can stay direct until the file exists).

## The rule

Server-side code must read env vars via `env.<domain>Config()`. Only
`src/lib/config/index.ts` may touch `process.env` directly.

```ts
// ✅
import { env } from '@/lib/config'

const { url } = env.databaseConfig()
const { bucket, region } = env.s3Config()
```

```ts
// ❌
const url = process.env.DATABASE_URL
const bucket = process.env.AWS_S3_BUCKET ?? ''
```

The `??` fallback in the ❌ example is the exact bug this rule prevents:
silent defaults hide misconfiguration until a downstream call fails in
production.

## Server-only scope

`EnvConfigService`'s constructor parses server-only secrets like
`DATABASE_URL`, `AWS_SECRET_ACCESS_KEY`, and `SENTRY_AUTH_TOKEN`. Importing
`@/lib/config` from a client bundle would either (a) throw at parse time
because those vars don't exist in the browser, or (b) leak the secrets into
the JS bundle. Neither is acceptable.

Safe import sites:

- Route handlers (`src/app/**/route.ts`)
- Server actions (`'use server'` files)
- React Server Components
- `src/lib/**`, `src/modules/**/service/**`
- `src/instrumentation.ts`
- `next.config.ts`
- `sentry.server.config.ts`, `sentry.edge.config.ts`

## Client-side exception

`NEXT_PUBLIC_*` vars are inlined into the browser bundle by Next.js. In
client-only files (`'use client'` components, `sentry.client.config.ts`),
read them directly:

```ts
// ✅ in sentry.client.config.ts
Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN })
```

Never import `@/lib/config` from a client file — even to grab a public
value. The transitive imports (Zod schemas for server secrets) will follow.

## Framework env vars

Next.js exposes a small set of build/runtime vars (`NEXT_RUNTIME`,
`NODE_ENV` in framework configs) that are framework state, not app config.
Reading these via `process.env` in framework integration files
(`src/instrumentation.ts`, sentry config files) is fine and is not what this
standard regulates. Everything else — domain secrets, third-party API keys,
URLs — goes through `env.*`.

## Adding a new env var

1. Add the field to the matching schema under
   `src/lib/config/schemas/<domain>.config.ts` using Zod. Mark it required
   unless it's genuinely optional in production — strict schemas are the
   point.
2. Wire it into the matching block in the `EnvConfigService` constructor
   in `src/lib/config/index.ts`.
3. If the var belongs to a new domain, mirror the existing pattern: create
   `<domain>.config.ts` with `<domain>ConfigSchema` + `I<Domain>Config`,
   then add a private field, parser block, and `<domain>Config()` getter
   on `EnvConfigService`.
4. Consume at call sites via `env.<domain>Config()`.

## Forbidden

- `process.env.*` outside `src/lib/config/index.ts`, except:
  - `NEXT_PUBLIC_*` reads in client-only files (see above).
  - Next.js framework vars (`NEXT_RUNTIME`) in framework integration files.
- Importing `@/lib/config` from a `'use client'` file or any module that
  ends up in the browser bundle.
- `z.string().optional()` (or `?? 'fallback'` at call sites) for secrets
  that are actually required — fail at boot, not at first use.
- Reading env vars at module top-level outside the schemas — it bypasses
  the validated, typed accessors and reintroduces ordering bugs.
