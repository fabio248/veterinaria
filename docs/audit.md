# Audit log: how to make an audited change

Every create, update, deactivation and reactivation is recorded in the bitácora (`audit_logs`) with who did it, atomically with the change. Viewing records is not logged.

## Rules

1. **Write through `src/lib/audit`, inside `runAudited`.** The change and its audit row commit together or not at all. The helpers only accept the transaction `runAudited` gives you, so they can't be called with the plain `prisma` client.
2. **Never hard-delete.** Deactivate instead. `delete` / `deleteMany` on domain models throws, and the database rejects any `UPDATE` / `DELETE` / `TRUNCATE` on `audit_logs`.
3. **No `updateMany` on audited models.** Bulk writes skip the audit log. Loop and use `auditedUpdate` instead.
4. **Secrets never land in `changes`.** `diff` always drops `password`, `passwordHash` and tokens, plus timestamps and `createdById` / `updatedById`. Use `auditEvent` for password resets, never `auditedUpdate` on the account row.
5. **Authorize first.** `requirePermission` comes before `runAudited`, and its user is the audit actor.

## Example: a server action

```ts
"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { auditedUpdate, runAudited } from "@/lib/audit/audited";

export async function renameUser(id: string, name: string) {
  const actor = await requirePermission("users:manage");
  return runAudited((tx) => auditedUpdate(tx, { actor }, "User", id, { name }));
}
```

Several writes in one transaction:

```ts
"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { auditedDeactivate, runAudited } from "@/lib/audit/audited";

export async function deactivateUser(id: string) {
  const actor = await requirePermission("users:manage");
  await runAudited(async (tx) => {
    await auditedDeactivate(tx, { actor }, "User", id);
    // Sessions aren't audited; this commits or rolls back with the deactivation.
    await tx.session.deleteMany({ where: { userId: id } });
  });
}
```

## API (`src/lib/audit/audited.ts`)

| Helper | Logs |
|---|---|
| `runAudited(fn)` | opens the transaction; `fn` receives the `AuditTx` |
| `auditedCreate(tx, ctx, model, data)` | `CREATE`, all fields `from: null` |
| `auditedUpdate(tx, ctx, model, id, data, { action? })` | `UPDATE` (or `ROLE_CHANGE`) with changed fields only; no row if nothing changed |
| `auditedDeactivate(tx, ctx, model, id)` / `auditedReactivate(...)` | `DEACTIVATE` / `REACTIVATE` |
| `auditEvent(tx, ctx, event)` | any action, e.g. `PASSWORD_RESET` with empty `changes` |

- `ctx` is an `AuditContext`: `{ actor }`. The IP and user agent are read from the current request automatically.
- The helpers set `createdById` / `updatedById` themselves.
- Pass scalar foreign keys (`roleId`), not `connect`.

`diff(before, after, { omit })` in `src/lib/audit/diff.ts` is shallow. JSON fields (dynamic form values) are compared deeply and stored whole when they change.

## Making a model auditable

1. Give it `createdById` / `updatedById` (FK to `User`) and `active` or `deletedAt` (see the conventions at the top of `prisma/schema.prisma`).
2. Add it to `AuditedModels` in `src/lib/audit/types.ts` and to `MODEL_CONFIG` in `src/lib/audit/audited.ts`. The config entry says how to deactivate it, e.g. `{ deletedAt: new Date() }`.
3. Make sure it's in `NO_HARD_DELETE_MODELS` in `src/lib/prisma.ts`.

Login and failed-login events are logged by the auth flow (`src/lib/audit/security-events.ts`); there's nothing to do for them.
