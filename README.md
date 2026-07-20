# Veterinaria

Veterinary clinic management system. Tech stack decisions are documented in
[`agent-os/product/tech-stack.md`](./agent-os/product/tech-stack.md).

## Getting started

1. Start a local PostgreSQL instance: `docker compose up -d`
   (matches the default `DATABASE_URL` in `.env`; edit both together if you change credentials)
2. Install dependencies: `npm install`
3. Apply the schema: `npx prisma migrate dev`
4. Start the dev server: `npm run dev`

Open [http://localhost:3000](http://localhost:3000).

## Structure

- `src/app` — Next.js App Router pages and API route handlers (`src/app/api/**`)
- `src/modules/{owners,patients,appointments,medical-records}` — modular monolith:
  each module has `schema` (Zod), `repository` (Prisma), and `service` (business logic) layers.
  `owners` and `patients` are implemented; `appointments` and `medical-records` follow the
  same pattern and are not yet built.
- `src/lib/prisma.ts` — shared Prisma client using the `@prisma/adapter-pg` driver adapter
- `prisma/schema.prisma` — database schema
