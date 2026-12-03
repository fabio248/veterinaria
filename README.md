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
`npm run test:e2e` (first time: `npx playwright install chromium`). It runs against a production build
(`E2E_DEV=1` for the dev server) and signs in as the seeded admin; see [`docs/testing.md`](./docs/testing.md).

## Deployment

Vercel + Neon: `main` is production, `develop` and every PR get a public preview with their own
database and dev users. Environments, env vars, releases and the first production admin:
[`docs/deployment.md`](./docs/deployment.md).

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
