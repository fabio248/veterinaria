# Veterinaria

Veterinary clinic management system. Tech stack decisions are documented in
[`agent-os/product/tech-stack.md`](./agent-os/product/tech-stack.md).

## Getting started

1. Start a local PostgreSQL instance: `docker compose up -d`
   (matches the default `DATABASE_URL` in `.env`; edit both together if you change credentials)
2. Copy `.env.example` to `.env` and set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and the
   `SEED_ADMIN_*` / `SEED_VET_*` dev accounts.
3. Install dependencies: `npm install`
4. Apply the schema: `npm run db:migrate` (after pulling a regenerated or breaking migration:
   `npm run db:reset`, which wipes the local database)
5. Seed permissions, roles, the dev accounts and demo patients: `npm run db:seed`
   (demo patients only go into an empty database)
6. Start the dev server: `npm run dev`, open [http://localhost:3000](http://localhost:3000) and sign
   in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

Checks: `npm run typecheck`, `npm run lint`, `npm test`; end-to-end against the seeded database:
`npm run test:e2e` (first time: `npx playwright install chromium`). The e2e setup signs in as the
seeded admin.

## Deployment (Vercel)

The production branch and every other branch/PR (as a preview) deploy on Vercel. `vercel.json` runs
`prisma migrate deploy` and `prisma db seed` before `next build`. Previews each get their own Neon
database branch and the `SEED_*` dev accounts; production gets permissions and roles only.

**First admin in production.** The seed never creates users there and sign-up is disabled, so
create the first admin once, by hand:

1. Copy the production connection string from the Neon console into a gitignored
   `.env.production.local` as `DATABASE_URL="..."` (Vercel marks it sensitive, so `vercel env pull`
   can't fetch it).
2. Run `DOTENV_CONFIG_PATH=.env.production.local npm run admin:create` and answer the prompts. It
   shows the target database before writing, asks for confirmation, and refuses if an active user
   can already manage users.
3. Sign in and create the other users from the app, then delete `.env.production.local`.

Phones on the LAN over plain HTTP can browse but not register arrivals (`crypto.randomUUID` needs
HTTPS or localhost).

## Structure

- `src/app` — Next.js App Router pages and API route handlers (`src/app/api/**`)
- `src/modules/<module>/{schema,repository,service}` — modular monolith (Zod schema → Prisma
  repository → service). `people` (owners and companions) and `patients` (incl. `YYYY-n` expediente
  numbers) back the arrival and queue flows; `appointments` and `medical-records` are not built yet.
- Specs: `agent-os/specs/` (arrival + queue: `2026-11-10-arrival-and-queue/plan.md`).
- `src/lib/prisma.ts` — shared Prisma client using the `@prisma/adapter-pg` driver adapter
- `src/lib/auth`, `src/lib/audit` — sessions/permissions and the bitácora (see `docs/auth.md`, `docs/audit.md`)
- `prisma/schema.prisma` — database schema
