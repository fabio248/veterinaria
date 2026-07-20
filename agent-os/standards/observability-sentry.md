# Sentry Observability

Conventions for using `@sentry/nextjs` in this project. Applies to all server
and client code that imports `@sentry/nextjs`, plus the root Sentry config
files and `next.config.ts`.

`@sentry/nextjs` is not installed yet — wire it up per this standard when the
project is ready to add error monitoring.

## Env-var access

Sentry secrets follow the project-wide `EnvConfigService` rule — see
[env-config-service.md](./env-config-service.md). Use `env.sentryConfig()`
on the server; in `sentry.client.config.ts`, read
`process.env.NEXT_PUBLIC_SENTRY_DSN` directly per the documented
client-side exception.

## Where to capture

- Never silently swallow errors in a `catch`. Either re-throw, or call
  `Sentry.captureException(err, { extra: { context, ...ids } })`.
- Do not wrap entire server actions or route handlers in try/catch just to
  log. Let errors propagate — an `onRequestError` hook in
  `src/instrumentation.ts` should report them with full request context.
- For root-layout/RSC crashes, `src/app/global-error.tsx` should call
  `Sentry.captureException(error)`. Do not duplicate this in nested
  `error.tsx` boundaries unless adding extra context.

## User identification

Call `Sentry.setUser` immediately after a session is established:

```ts
Sentry.setUser({ id: user.id, email: user.email })
```

- Only pass `id` and `email`. Never include names, addresses, phone numbers,
  or any patient/medical data.
- Clear the binding on logout with `Sentry.setUser(null)`.

## PII rules

Never put the following in `extra`, `tags`, breadcrumbs, or any Sentry
payload:

- Raw user input (form bodies, query strings with user content)
- Patient medical data (diagnoses, treatment notes, lab results, attachments)
- Owner addresses, phone numbers
- Payment/card data
- Auth tokens, password hashes, reset tokens

When you need to reference a user-owned record, send only the database `id`
and look it up later from logs.

## Tags & breadcrumbs

- `Sentry.setTag('feature', '<module>')` at module boundaries
  (e.g., `'owners'`, `'patients'`, `'appointments'`) — makes filtering in the
  Sentry UI usable.
- `Sentry.addBreadcrumb({ category, message })` for non-error business
  events you'd want to see leading up to an error (appointment booked,
  medical record saved, patient created).

## Sample rates

- `tracesSampleRate`: **0.2** in production, **1.0** in development.
- `replaysSessionSampleRate`: **0** — no normal-session replay.
- `replaysOnErrorSampleRate`: **1.0** — replay only on errors, with
  `maskAllText`, `maskAllInputs`, and `blockAllMedia` enabled.

Do not raise replay sample rates without sign-off — this codebase handles
patient health data.

## Releases

Releases and source-map uploads are controlled by `withSentryConfig` in
`next.config.ts` plus `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT`.
Never set `release` manually in `Sentry.init`.

## Forbidden

- `console.error(err)` as a substitute for `Sentry.captureException`.
- Reading Sentry env vars via `process.env.*` outside
  `src/lib/config/index.ts` (and `sentry.client.config.ts`, see above).
- Setting `replaysSessionSampleRate > 0`.
- Passing user objects (`Sentry.setUser(user)`) without picking only
  `id` and `email`.
- Wrapping server actions in try/catch purely to log to Sentry.
