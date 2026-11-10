# Veterinaria

Veterinary clinic management system. Tech stack decisions are documented in
[`agent-os/product/tech-stack.md`](./agent-os/product/tech-stack.md).

## Getting started

1. Start a local PostgreSQL instance: `docker compose up -d`
   (matches the default `DATABASE_URL` in `.env`; edit both together if you change credentials)
2. Install dependencies: `npm install`
3. Apply the schema: `npm run db:migrate` (after pulling a regenerated init migration: `npm run db:reset`)
4. Load demo data: `npm run db:seed` (empty database only)
5. Start the dev server: `npm run dev`

Checks: `npm run typecheck`, `npm run lint`, `npm test`; end-to-end (seeded DB, `AUTH_DEV_STUB=true`):
`npm run test:e2e` (first time: `npx playwright install chromium`).

Open [http://localhost:3000](http://localhost:3000).

## Structure

- `src/app` — Next.js App Router pages and API route handlers (`src/app/api/**`)
- `src/modules/<module>/{schema,repository,service}` — modular monolith (Zod schema → Prisma
  repository → service). `people` (owners and companions) and `patients` (incl. `YYYY-n` expediente
  numbers) back the arrival and queue flows; `appointments` and `medical-records` are not built yet.
- Specs: `agent-os/specs/` (arrival + queue: `2026-11-10-arrival-and-queue/plan.md`).
- `src/lib/prisma.ts` — shared Prisma client using the `@prisma/adapter-pg` driver adapter
- `prisma/schema.prisma` — database schema
