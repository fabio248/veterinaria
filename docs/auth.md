# Auth: how to protect a page, action or API route

Everything lives in `src/lib/auth/`. Import from there; don't call Better Auth or Prisma's session tables directly.

## Rules

1. **Check permissions, never roles.** Use `can(user, "patients:write")`, not `user.role.key === "admin"`. Roles are data; new ones (`practicante`, `recepcion`) get added without touching your code.
2. **Every mutation checks on the server.** Each server action calls `requirePermission(...)` first. Each route handler is wrapped in `withPermission(...)`.
3. **Hiding UI is cosmetic.** `<Can>` only hides buttons. The action behind the button still needs its own check.
4. **Routes come from `ROUTES`** (`src/lib/routes.ts`). Never hardcode paths like `"/iniciar-sesion"`.
5. **Need a new permission?** Add it to `PERMISSIONS` in `src/lib/auth/permissions.ts` (key + Spanish description) and to the right role in `ROLE_DEFAULTS`, then run `npx prisma db seed`.

## API

| Helper | Use in | Behavior |
|---|---|---|
| `getCurrentUser()` | anywhere on the server | `SessionUser \| null`, cached per request |
| `requireUser()` | pages, layouts, actions | returns `SessionUser` or redirects to login |
| `requirePermission(p)` | **server actions** | returns `SessionUser`, redirects to login, or throws `ForbiddenError` |
| `requirePagePermission(p)` | pages, layouts | returns `SessionUser` or redirects to login / `/sin-acceso` |
| `withPermission(p, handler)` | **route handlers** | 401 without a session, 403 without the permission |
| `can(user, p)` | anywhere | `boolean` |
| `<Can permission={p}>` | server components | renders children only with the permission |

Pages under `src/app/(app)/` already require a session (the group layout checks it). Permission checks are still up to each page.

## Examples

### A page that needs a permission

```tsx
// src/app/(app)/pacientes/page.tsx
import { requirePagePermission } from "@/lib/auth/authorize";

export default async function PatientsPage() {
  const user = await requirePagePermission("patients:read");
  return <h1>Pacientes de {user.name}</h1>;
}
```

### A server action (mutation)

```ts
// src/app/(app)/pacientes/actions.ts
"use server";

import { requirePermission } from "@/lib/auth/authorize";

export async function renamePatient(id: string, name: string) {
  const user = await requirePermission("patients:write"); // always first
  // ...validate input, then write (use the audited helpers once PR 4 lands)
  return { id, name, updatedById: user.id };
}
```

To turn a missing permission into a form message instead of an error:

```ts
import { ForbiddenError, requirePermission } from "@/lib/auth/authorize";

export async function saveConsultation(formData: FormData) {
  "use server";
  try {
    await requirePermission("consultations:write");
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "No tienes permiso para guardar consultas." };
    throw error; // keeps the login redirect working
  }
  // ...
  return { error: undefined, notes: formData.get("notes") };
}
```

### A route handler

```ts
// src/app/api/patients/route.ts
import { NextResponse } from "next/server";
import { withPermission } from "@/lib/auth/authorize";

export const GET = withPermission("patients:read", async (request, _context, user) => {
  return NextResponse.json({ requestedBy: user.id, query: request.nextUrl.search });
});
```

With dynamic params, type the context as usual:

```ts
type RouteParams = { params: Promise<{ id: string }> };

export const PATCH = withPermission("patients:write", async (request, { params }: RouteParams) => {
  const { id } = await params;
  return NextResponse.json({ id });
});
```

### Hiding a button

```tsx
import { Can } from "@/components/Can/Can";

<Can permission="queue:manage">
  <button type="button">Llamar siguiente</button>
</Can>;
```

## Passwords: invites and links

Nobody types another person's password. `src/lib/auth/password-links.ts` emails a one-time link (valid 48 h; sending a new one revokes the old):

- **New user:** the admin fills in name, email and role; the person gets an invite and creates their password at `/nueva-contrasena`.
- **Forgotten password:** the admin presses «Enviar enlace para restablecer» on the user's page. The old password keeps working until a new one is set; setting it signs the person out everywhere.
- **Own password:** any signed-in user, from the account menu → «Cambiar contraseña» (`/cuenta/contrasena`).

Better Auth's own `/request-password-reset` and `/reset-password` HTTP endpoints are disabled: links are created and consumed only by our server actions, which authorize and audit them (`PASSWORD_LINK_SENT`, `PASSWORD_CHANGE`). Email goes out through Gmail (`GMAIL_USER`, `GMAIL_APP_PASSWORD`); without them, outside production, it is printed in the server log.

## Permissions (v1)

| Key | admin | medico_veterinario |
|---|---|---|
| `users:read` | ✓ | |
| `users:manage` | ✓ | |
| `audit:read` | ✓ | |
| `patients:read` | ✓ | ✓ |
| `patients:write` | ✓ | ✓ |
| `queue:manage` | ✓ | ✓ |
| `queue:supervise` | ✓ | |
| `consultations:read` | ✓ | ✓ |
| `consultations:write` | ✓ | ✓ |
| `forms:manage` | ✓ | |

`forms:manage` ("Diseñar los formularios del expediente") lets a user change the configurable forms (add, retire, reorder fields; publish). Admin-only by default; reading the forms needs no extra permission beyond the record's own.

Owners (`/api/owners`) are part of the patient record, so they use `patients:read` / `patients:write`.

Clinical records are separate: `consultations:read` ("Ver consultas e historial clínico") is required to read consultations and a patient's clinical history, including SOAP notes, diagnosis and plan. `patients:read` only covers the patient and owner data (identification, contact, intake) and **does not** authorize reading SOAP information. It is granted initially to admins and veterinarians only; non-clinical roles such as recepción must not get it. The consultation module checks it through `CONSULTATION_PERMISSIONS` in `src/modules/consultations/constants.ts`. Consultation writes (create, update, close) require `consultations:read` as well as `consultations:write`, because they return the full clinical record.
