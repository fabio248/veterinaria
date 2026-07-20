# Typed Constants

Domain literals in this project are defined once as `as const` objects, co-located
in their domain module, and consumed everywhere. Bare string literals for these
values — repeated in comparisons, arrays, switch cases, or object keys — are not
acceptable. A typo in a bare literal compiles silently and ships a bug; a typo
against a constant fails at the type level.

## What counts as a domain literal

- **Non-Prisma domain literals** — status/category values not already backed
  by a Prisma `enum` (e.g. a future `MedicalRecordAttachmentType`), defined in
  `src/modules/<domain>/constants.ts`.
- **Route paths** — page and API paths (`src/lib/routes.ts`).

Prisma-backed enums (`AppointmentStatus`, `PatientSpecies`) are already typed
by the generated client — do not duplicate them as a second `as const` object.
Import the generated enum instead.

## The rule

```ts
// ✅
import { AppointmentStatus } from '@/generated/prisma/client'
import { ROUTES } from '@/lib/routes'

if (appointment.status === AppointmentStatus.CONFIRMED) { /* … */ }
redirect(ROUTES.patientDetail(patientId))
```

```ts
// ❌
if (appointment.status === 'confirmed') { /* … */ }
redirect(`/patients/${patientId}`)
```

## Derive the type from the const

For non-Prisma domain literals, the runtime object is the single source of
truth; the union type follows it. Do not maintain a parallel hand-written
union — it drifts.

```ts
// ✅
export const ATTACHMENT_TYPE = { LAB_RESULT: 'lab_result', IMAGING: 'imaging' } as const
export type AttachmentType = (typeof ATTACHMENT_TYPE)[keyof typeof ATTACHMENT_TYPE]
```

```ts
// ❌ — two sources that can silently diverge
export type AttachmentType = 'lab_result' | 'imaging'
const VALID_TYPES = ['lab_result', 'imaging']
```

## Where constants live

Co-located per domain, not in a central dump:

- Domain-specific → `src/modules/<domain>/constants.ts`.
- Cross-cutting (used app-wide, no single domain owner) → `src/lib/`
  (e.g. `src/lib/routes.ts`).

## External-contract exception

Field names or response values owned by an external system (a future payment
gateway, e-invoicing provider, etc.) are centralized as named constants so
call sites reuse one definition — but the string **values** are fixed by the
contract and must mirror it byte-for-byte. Only the constant's *name* is ours
to choose.

## Out of scope

This standard does not regulate:

- **UI copy** (labels, button text, messages, aria-labels) — an i18n
  concern, handled separately, not a constants concern.
- **One-off literals** used in a single place with no duplication risk.
- **HTTP status codes** — well-understood numerics; leave inline.

## Forbidden

- Bare string literals for any domain value listed above, anywhere outside its
  constants file.
- A hand-written union type that mirrors an `as const` object instead of being
  derived from it.
- A hand-written union that duplicates a Prisma-generated enum instead of
  importing it.
