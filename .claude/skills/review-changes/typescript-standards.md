---
paths:
  - 'src/**/*.ts'
  - 'src/**/*.tsx'
---

# TypeScript Conventions

Reference doc for the `review-changes` skill. Only flag violations of these rules when they represent a **critical** issue (per `SKILL.md`).

## Naming

- Files with the same case-insensitive name may not coexist in the same directory (no `user.ts` and `User.ts` together)
- Filenames are lowercase (kebab-case where multi-word), e.g. `owner.repository.ts`, `patient.service.ts`. React component files match the component (`AppointmentForm.tsx`).
- Directory names are all lowercase
- **Acronyms**: only the first letter capitalized (`HttpRequest`, not `HTTPRequest`)
- UpperCamelCase: classes, interfaces, types, enums, enum members, React components
- lowerCamelCase: methods, functions, parameters, properties, local variables, private fields
- Module-scope constants in this repo use `UPPER_SNAKE_CASE` (e.g. `SESSION_DURATION_MS`, `RATE_LIMIT_MAX`). Match the surrounding file.

## Types and Nullability

- Prefer `??` over `||` — `??` only triggers on `undefined`/`null`
- `!` non-null assertions are forbidden. Use type narrowing instead.
- Do not use `as any` or other escape-hatch type assertions. Avoid `any` explicitly and implicitly. Prefer `unknown` and narrow.
- `tsconfig.json` runs with `strict: true`; do not write code that relies on relaxing it.

## Code Structure

- Put new interfaces and types with more than one or two members into their own files (e.g. under the relevant module) and import them where used.
- Server-only modules (anything reading `env.*`, `db`, secrets, or under `src/lib/auth`) must not be imported by client components. Flag if a `'use client'` file pulls in server-only code.

## Server vs Client

- `process.env` is only read in `src/lib/config/index.ts`. Everywhere else uses `env.*` from `@/lib/config`. Flag direct `process.env.X` reads outside that file (and outside `next.config.ts` / `sentry.*.config.ts` / `src/instrumentation.ts`, where the standard explicitly allows it).
- Only `NEXT_PUBLIC_*` env vars may appear in client components. Flag any other env var read from a `'use client'` file.

## Miscellaneous

- Do not declare multiple variables on one line
- Use `const` instead of `let`; do not use `var`
- Prefer `undefined` over `null` for new code; existing Prisma APIs return `null`, which is fine to handle
- Compatibility with `strict: true`: do not use `with`, `delete` without an object, alias `eval` or `arguments`, use `arguments.callee`, or rely on `this` referring to the global object in a function

## Dot vs Bracket Notation

- Use `object.theProperty` for member variables and methods
- Use `object['theProperty']` for serialized names, external API payloads, and string-keyed access

## Security

- Never use `eval` or `setTimeout`/`setInterval` with string arguments.
- Never log credentials, tokens, full request bodies, or PII (emails, addresses, payment data). Sentry events follow the same rule — see `agent-os/standards/observability-sentry.md`.

## Error Handling

- When rejecting a `Promise`, reject with an `Error` object — not a string or other value.
- Do not create empty `catch` blocks that swallow errors. Filter the errors of interest and re-throw or forward the rest (Sentry capture is fine; silently dropping is not).

## Testing Requirements

- Tests live in `.spec.ts` files, alongside the source or in a `tests` directory
- Shared helpers go in `.test.ts` files
- Strongly prefer integration-style tests to unit-style tests. Mock as little as possible (real Prisma against a test DB beats a mocked client).
