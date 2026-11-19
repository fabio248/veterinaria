# Technical review: data-model.md + architecture.md vs. plan §6, Next 16 and Prisma 7

Reviewer: backend/full-stack. Date: 2026-11-10.

**Inputs**
- [`plan.md`](./plan.md) §6, both rounds. This is the authority.
- [`data-model.md`](./data-model.md) (DM) and [`architecture.md`](./architecture.md) (ARCH), both written before
  the PO answered.
- [`flows-v1.md`](./flows-v1.md), the parallel UX v1, for cross-spec consistency.
- The repo: `prisma/schema.prisma`, `src/**`, `package.json`, `agent-os/standards/*`.

**Claims checked against the installed toolchain:**
- Prisma 7.8.0, with `prisma validate` and `prisma migrate diff` run on scratch schemas.
- Next 16.2.10, via `node_modules/next/dist/docs`.

The fixes are written into [`tech-v1.md`](./tech-v1.md).

**Severity**
- **S1**: wrong data or a broken flow in production.
- **S2**: a correctness or concurrency bug under realistic use, or a large rework later.
- **S3**: hand-waved, inconsistent, or a footgun.
- **S4**: over-engineering worth cutting.

---

## S1: blocking

### 1. Retries become duplicate patients and entries once the per-day uniqueness goes

DM relies on `@@unique([clinicDayId, patientId])`, and ARCH on a partial unique index. Both catch a
resent enqueue. §6 says the same pet may queue several times a day, so both constraints have to go.

- DM has no idempotency key at all.
- ARCH has `clientRequestId @unique`, but on register-new a concurrent replay fails first on the DUI unique
  (`GUARDIAN_DUI_EXISTS`) or the file-number unique, before it ever reaches the key. On a cellular network,
  "lost response, resend" is the normal case.

**Fix** (tech-v1 §6):
- Take `pg_advisory_xact_lock(hashtext(clientRequestId))` as the first statement, then look the key up.
  Replays get 200 with the stored result.
- The duplicate check becomes a 409 `DUPLICATE_ACTIVE` **warning** that the client overrides with
  `allowDuplicate`, resending the **same** key.

### 2. Derived-only ordering can't express §6's queue

DM §5 and ARCH §6 order by `triage, arrivedAt` with "no position column". §6 removes triage and adds:
- manual up/down moves,
- «Pasar al frente»,
- an «Emergencia» group pinned on top.

None of these can be derived. DM's open question 8 ("No manual reordering") is now answered the other way.

**Fix** (tech-v1 §4): store `sortKey Int` and `isEmergency`, and serialise every order-sensitive write on
the `clinic_days` row lock. A move swaps two keys and carries an `expectedNeighborId` guard.

### 3. The expediente-number design is the wrong scheme, and the replacement has a hidden collision

DM's per-species `C-26-0134` (an immutable prefix, and a counter keyed on species) is superseded. A naive
port to `YYYY-n` keeps DM's "counter + `@unique` backstop", which **fails at the counter whenever a
hand-typed paper number already holds `2026-n`**. Every later auto registration then dies on P2002 until
someone bumps the counter by hand.

**Fix** (tech-v1 §3):
- After bumping the counter, skip any number that already exists, soft-deleted rows included.
- If a concurrent manual insert wins the race, retry the transaction once.
- Store only the canonical uppercased form, so a plain `@unique` gives the case-insensitive uniqueness §6
  asks for. Neither draft canonicalised, so `2026-a` and `2026-A` would have coexisted.

---

## S2: concurrency and correctness

### 4. `FOR UPDATE SKIP LOCKED` for «siguiente» calls patients out of order (ARCH §6)

`SKIP LOCKED` skips the true head whenever *any* transaction holds that row: a note edit, a triage or
emergency edit, a move. A FIFO the staff must trust then silently calls patient #2 first. The pattern suits
work queues where order doesn't matter, and this queue's order does.

**Fix:**
- Serialise on the per-day lock, which is already needed for moves. Contention is a handful of phones.
- Add `expectedEntryId` (flows-v1 §7.4) so the caller gets what the button promised.

### 5. Deleting a patient races with «Iniciar atención»

§6 allows a soft delete only while there are no visits. A naive "count visits = 0, then set `deletedAt`"
races with start creating a Visit. The FK check on the visit insert takes `FOR KEY SHARE`, which **doesn't
conflict** with an UPDATE of a non-key column, so both commit, leaving a visit on a deleted patient.

**Fix:**
- Delete takes `FOR UPDATE` on the patient.
- Start and enqueue take `FOR SHARE`.
- Use a documented global lock order (tech-v1 §5.3).

### 6. `@db.Date` and "today" in raw SQL

Both drafts compute `clinicToday()` correctly but never say how the value reaches a `@db.Date` column.
Passing a JS `Date` built in local time, or `new Date()` truncated on a UTC server, shifts the day after
18:00 local.

**Fix:** pass the `'YYYY-MM-DD'` string as `$1::date`, or as a `Date` at UTC midnight. Do the ClinicDay
upsert in raw SQL (`INSERT … ON CONFLICT (date) DO UPDATE … RETURNING`): it both creates the row and locks
it, which also avoids Prisma `upsert`'s P2002 on concurrent first inserts.

### 7. ID and audit column types don't line up

DM sets every audit column to `@db.Uuid`, and its own `@@index`/relations use TEXT ids. Meanwhile the kept
`Appointment.patientId` / `MedicalRecord.patientId` are TEXT and must match `Patient.id`. Auth's `User.id`
type is unknown, so pre-typing audit columns `@db.Uuid` risks an `ALTER COLUMN TYPE` the day auth adds FKs.

DM's `uuid(7)` is generated client-side, so every raw `INSERT` in the drafts (counters, ClinicDay) needs an
explicit id anyway, and the B-tree locality gain is irrelevant at roughly 20k rows.

**Fix:** keep `uuid()` TEXT throughout, plus plain `String` audit columns.

### 8. Undo isn't "fully undoable"

Both drafts and ux.md assume a 10 s undo window. §6 says undo at any time.

**Fix:** cancel/restore for entries; delete/restore for a mistaken patient, which cancels its active entries
with `PATIENT_DELETED`; and `release` for a mis-tapped start, which deletes the empty Visit. Replays of every
transition are idempotent by target state.

### 9. The end-of-day sweep is too lazy or underspecified

- **DM** sweeps "when the next ClinicDay is created", i.e. on Thursday's first arrival. Stats are wrong for
  days, and if the clinic doesn't open again soon, never fixed.
- **ARCH** says "lazy close on next read" but gives no predicate.
- **flows-v1 §9.3** adds a Vercel cron, which the brief rules out.

**Fix:** one idempotent SQL statement (tech-v1 §5.4), run from `after()` on `GET /api/queue` and before
enqueue. Reads filter by today's day, so they never depend on it.

### 10. Neon pooled vs. direct URL is hand-waved, and Prisma 7 changed the knob

Both drafts say "use a direct URL for migrations". Prisma 7's `defineConfig` datasource has only `url` and
`shadowDatabaseUrl` (checked in `@prisma/config` types); there's no `directUrl`.

**Fix:** `prisma.config.ts` must read the **unpooled** URL. The runtime `PrismaPg` adapter uses the pooled
one with a small `max`. Also raise the interactive transaction `maxWait` and `timeout` above their 2 s and 5 s
defaults, because a Neon cold start plus several round trips can exceed them on the first Monday request.

---

## S3: inaccurate claims and hand-waving

### 11. Partial indexes and extensions in Prisma

- **DM §6** says Prisma "can't declare a partial unique index" and hand-written ones show up as drift. That's
  outdated: Prisma 7.8 has the `partialIndexes` preview (`@@unique([…], where: raw("…"))`), and I verified it
  in `migrate diff`.
- **ARCH §1** puts the trigram and partial indexes in raw migration SQL. The partial ones would be dropped as
  drift on the next `migrate dev`.
- **GIN `gin_trgm_ops`** is GA in schema syntax.

tech-v1 needs **no** partial index once the per-day unique is gone, so it uses no preview features.
`CREATE EXTENSION pg_trgm` stays hand-added to the init migration; Prisma doesn't diff extensions without
`postgresqlExtensions`.

### 12. Owner model conflicts with §6

The plan's `PatientPerson` M:N (OWNER/RESPONSIBLE roles, `isPrimaryContact`, service-enforced single
primary, auto-linking every bringer) answers a question the PO answered differently: **one owner set at
first registration, plus a per-visit "brought by"**.

**Fix:**
- `Patient.ownerId`.
- `QueueEntry.broughtById`, always stored so history survives an owner change.
- Past bringers derived from entries.

This removes a table, the primary-contact invariant, and a join in every search. The kept models need no
change: they only reference `Patient`.

### 13. Triage residue

Triage leaks into enums, indexes, the `Visit` columns, `suggestTriage`, the tests and the copy. All of it goes.

`EMERGENCY` as a `VisitReason` duplicates the flag. tech-v1 keeps only `isEmergency`, and flows-v1 §3.1
("also records motivo EMERGENCY") should read it from the flag. The reason chips follow flows-v1, which drops
Eutanasia.

### 14. Search inconsistencies

- **Ranking.** ARCH requires *every* token to match (`ILIKE`). DM ranks with an averaged best match. Keep
  DM's, since it tolerates typos.
- **DUI.** ARCH searches DUI digit *prefixes* (4–8 digits). That enables enumeration and makes the §6
  masking pointless. tech-v1 matches DUI exactly and only after the check digit validates.
- **Expediente.** Neither draft searches by expediente once numbers are free text. tech-v1 always tries the
  exact canonical match first.

### 15. Persons: `PersonPhone[]` with `isWhatsApp`/`isPrimary`, and a phone trigram index

The paper form has one «Teléfono celular». tech-v1 keeps a single `Person.phone` with a B-tree index.
Partial phone search is a sequential `LIKE` over a few thousand rows.

### 16. Route paths

ARCH §10 uses English page URLs (`/intake`, `/queue`), but §6 wants Spanish ones. Folders become `llegada/`,
`cola/` and `pacientes/[patientId]/`, components stay English, and `ROUTES` is the only file containing the
Spanish segments. API paths stay English.

### 17. Theme

Both drafts force the light theme. §6 says follow the system, with a toggle. Reading the cookie in the root
layout (`await cookies()`) makes every route dynamic, which is fine because they're all authenticated, but it
should be stated.

### 18. Existing-code footguns the new flows will trip on

- No `postinstall: prisma generate` (the Vercel build breaks).
- Client components must import enums from `@/generated/prisma/enums`, which is isomorphic, never from
  `/client`. The typed-constants standard's example imports from `/client`, which works server-side only.
- `src/lib/prisma.ts` reads `process.env` directly.
- Zod is still written in v3 style.

### 19. Cross-spec drift with flows-v1

These are resolved in tech-v1, which takes precedence for data, API and concurrency:

| Topic | flows-v1 | tech-v1 |
|---|---|---|
| Move ordering | fractional `sortKey` + `version` CAS | integer swap under the day lock + neighbour guard; same UX |
| Idempotency | 24 h per-intent key store | creates use a key; actions are idempotent by target state |
| End-of-day close | cron | no cron (lazy sweep) |
| Species chips | omit «Ave», although `BIRD` exists in the enum and the DB | needs a UX call (non-blocking) |

---

## S4: over-engineering to cut, or defer for a small team and a twice-a-week clinic

| Draft item | Verdict |
|---|---|
| `uuid(7)`, Timestamptz on the kept tables | Cut `uuid(7)`. Keep Timestamptz on new tables only. |
| `PatientPerson` M:N + roles + primary contact | Cut (#12). |
| `PersonPhone` table | Cut (#15). |
| `version` column on entries (ARCH) / per-intent idempotency store (flows-v1) | Cut. Status CAS, the neighbour guard and replay-as-success cover it. |
| `SKIP LOCKED` claiming | Cut (#4). |
| Per-species prefix map and `FileNumberCounter(prefix, year)` | Cut. One row per year. |
| ETag/304 in Phase 4 | Defer. About 25 KB gzip every 5 s on a few phones is fine. |
| Lighthouse CI budgets, bundle analyzer, three Playwright device projects as required checks | Defer Lighthouse and the analyzer. Keep phone + tablet + desktop e2e, because §6 makes tablets real. |
| `ClinicDay.openedAt`/`closedById`, manual «Cerrar jornada» | Cut. The day close is automatic. |
| Fast-lane filter, triage suggestion | Cut (PO). |
| Visit stub with reasons/triage/status/broughtBy copies | Shrink to `{ patientId, queueEntryId, createdAt, createdById }`. Everything else is read through the entry. |
| A `QueueEvent` table | **Add.** flows-v1 shows move/reinstate history («Subida por Ana R.»). One append-only table is cheaper than a growing set of `*ById` columns. |

---

## What the drafts got right (kept)

- Normalising text in TS rather than with `unaccent`.
- Trigram GIN indexes on the normalised names.
- POST search, so PII stays out of URLs.
- Route Handlers + TanStack Query rather than Server Actions (sequential dispatch, no abort).
- 5 s visibility-aware polling.
- The CAS-per-transition style.
- The auth seam with a production-throwing dev stub.
- Typed `satisfies Record<Enum, string>` catalogs.
- Regenerating init (PO confirmed).
- `postinstall`.
- Clinic-timezone `clinicToday()`.
