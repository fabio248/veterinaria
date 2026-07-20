# Tech Stack

## Frontend

- **Next.js 16 (App Router)** — fullstack framework; SSR via React Server Components (React 19)
- **TypeScript** — strict mode across app and modules
- **SCSS (Sass)** — custom stylesheets with design token variables, nesting, and mixins; no utility-first framework
- **TanStack React Query** — client-side data fetching, caching, and server-state management
- **Formik** — form state and validation on the client (patient intake, appointment booking, medical record entry)

## Backend

- **Next.js Route Handlers** — REST API layer
- **Zod** — type-safe schema validation shared between frontend and backend
- **Modular monolith structure:** `/modules/{owners,patients,appointments,medical-records}` with Route Handler → Schema → Service → Repository layers

## Database

- **PostgreSQL** — primary relational database
- **Prisma** — type-safe ORM (`@prisma/adapter-pg` over `pg`); UUID PKs, soft deletes

## Storage & Assets

- **AWS S3** — asset storage for pet photos and medical documents (lab results, imaging); uploads/downloads via presigned URLs (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)

## Hosting & Infrastructure

- **Vercel** — Next.js hosting and deployment
- **Neon** — serverless PostgreSQL
- **Sentry** — error and performance monitoring (`@sentry/nextjs`)

## Security

- Passwords: bcrypt (cost factor ≥ 12)
- Sessions: opaque tokens stored hashed in `user_sessions` (not JWT)
- Rate limiting: 5 attempts/IP/15 min on login, registration, password reset

## Not included (for now)

Payments, e-invoicing, shipping, and email/SMS notification integrations were intentionally left out of this initial stack — core scope is owners, patients, appointments, and medical records. Add these later as separate modules if/when the clinic needs billing or automated reminders.
