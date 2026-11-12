# Arrival & Queue — technical spec v1 (2026-11-10)

Scope: Flow 1 «Registrar llegada» and Flow 2 «Cola», up to the hand-off into the expediente.

**Precedence:** [`plan.md` §6](./plan.md) (PO answers) > this file (data, API, concurrency) >
[`flows-v1.md`](./flows-v1.md) (screens, copy, UI behaviour) > the drafts. Rationale for each change:
[`review-tech.md`](./review-tech.md).

> **Update 2026-11-12 (after merging `develop`'s auth and audit):** the code follows the team's
> `docs/auth.md` and `docs/audit.md`, which override this file where they differ:
> - Real sessions (Better Auth) replace the auth seam and `AUTH_DEV_STUB`. Routes check permissions:
>   search `patients:read`; arrivals and queue `queue:manage`; patient create/edit/delete
>   `patients:write`; releasing someone else's consultation needs the admin-only `queue:supervise`
>   (was `QUEUE_MANAGE`).
> - Every write goes through `runAudited` with the signed-in user as actor, and all `*ById` columns are
>   foreign keys to `users`. `QueueEvent` / `queue_events` is dropped: queue history lives in the
>   bitácora (`audit_logs`, entity `QueueEntry`). The end-of-day sweep logs its no-shows with no actor.
> - Nothing is hard-deleted. «Devolver a la cola» after «Iniciar atención» sets the visit to
>   `CANCELLED`; starting again reopens the same visit (one per queue entry).

**Still valid from the drafts** (not repeated here):
- Module layering and the isomorphic / `server-only` split ([architecture §2](./architecture.md)).
- The `route()` wrapper, the error shape and `DomainError` (arch §3).
- The auth seam (arch §8).
- `normalizeText()` in TS instead of `unaccent` ([data-model §3](./data-model.md)).
- The ranked `word_similarity` text search (data-model §7, changed as in §7).
- The i18n catalogs (arch §11).
- SCSS mixins and container queries (arch §12, apart from theme and breakpoints, which come from flows-v1 §11–12).

**Verified on the installed versions** (Next 16.2.10, Prisma 7.8.0, Zod 4.4):
- §1 passes `prisma validate`, and `prisma migrate diff` emits the GIN `gin_trgm_ops` indexes natively. That
  means no raw-SQL indexes and no preview features.
- The Prisma 7 config datasource has only `url` and `shadowDatabaseUrl`; there's no `directUrl`.
  `prisma.config.ts` therefore reads Neon's **unpooled** URL, and the runtime adapter uses the pooled one.
- Route Handlers aren't cached by default. `params` is a Promise, typed with the global
  `RouteContext<'/api/…/[id]'>`. `after()` runs through `waitUntil` on Vercel.

---

## 1. Schema (`prisma/schema.prisma`, full replacement)

| What | Rule |
|---|---|
| `Owner` | Becomes `Person` |
| `Appointment`, `AppointmentStatus`, `MedicalRecord` | Copied unchanged. They reference `Patient` only, so the owner change doesn't touch them. |
| IDs | Stay `uuid()` TEXT, like the existing tables. FK column types must match `appointments."patientId"` TEXT. |
| Audit `*ById` columns | Plain `String`, no FK. Auth adds the relations later. |

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

/// Owner or companion. nameNorm = normalizeText(firstNames + " " + lastNames), written by the repository only.
model Person {
  id          String    @id @default(uuid())
  firstNames  String
  lastNames   String
  nameNorm    String
  dui         String?   @unique @db.Char(9) // 9 digits, check digit validated; unique incl. soft-deleted
  phone       String?                       // digits only, SV = 8 digits
  email       String?                       // lowercased, NOT unique
  address     String?
  createdAt   DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @db.Timestamptz(3)
  deletedAt   DateTime? @db.Timestamptz(3)
  createdById String
  updatedById String?

  ownedPatients  Patient[]    @relation("PatientOwner")
  broughtEntries QueueEntry[] @relation("QueueEntryBroughtBy")

  @@index([nameNorm(ops: raw("gin_trgm_ops"))], type: Gin)
  @@index([phone])
  @@map("people")
}

enum PatientSpecies {
  DOG
  CAT
  BIRD
  RABBIT
  OTHER
}

enum PatientSex {
  MALE
  FEMALE
  UNKNOWN
}

enum ReproductiveStatus {
  INTACT
  NEUTERED
  UNKNOWN
}

model Patient {
  id                 String             @id @default(uuid())
  fileNumber         String             @unique // canonical (§3); unique incl. soft-deleted ⇒ never reused
  name               String
  nameNorm           String
  species            PatientSpecies
  speciesOther       String?                    // required iff species = OTHER
  sex                PatientSex         @default(UNKNOWN)
  reproductiveStatus ReproductiveStatus @default(UNKNOWN)
  breed              String?
  color              String?
  temperament        String?
  birthDate          DateTime?          @db.Date
  birthDateEstimated Boolean            @default(false)
  weightKg           Float?
  photoUrl           String?
  ownerId            String                     // set at first registration
  owner              Person             @relation("PatientOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  createdAt          DateTime           @default(now()) @db.Timestamptz(3)
  updatedAt          DateTime           @updatedAt @db.Timestamptz(3)
  deletedAt          DateTime?          @db.Timestamptz(3)
  createdById        String
  updatedById        String?
  deletedById        String?

  queueEntries   QueueEntry[]
  visits         Visit[]
  appointments   Appointment[]
  medicalRecords MedicalRecord[]

  @@index([ownerId])
  @@index([nameNorm(ops: raw("gin_trgm_ops"))], type: Gin)
  @@map("patients")
}

model FileNumberCounter {
  year      Int @id // clinic-local year
  lastValue Int @default(0)

  @@map("file_number_counters")
}

/// One row per clinic-local date. Its row lock is the per-day queue mutex (§4).
model ClinicDay {
  id             String       @id @default(uuid())
  date           DateTime     @unique @db.Date
  lastTurnNumber Int          @default(0)
  closedAt       DateTime?    @db.Timestamptz(3) // set by the lazy sweep (§5.4)
  entries        QueueEntry[]

  @@map("clinic_days")
}

/// «Emergencia» is QueueEntry.isEmergency, not a reason. Chips per flows-v1 §3.
enum VisitReason {
  CONSULTATION
  VACCINATION
  DEWORMING
  PRE_SURGICAL
  FOLLOW_UP
  SURGERY
}

enum QueueStatus {
  WAITING
  CALLED
  IN_CONSULTATION
  DONE
  NO_SHOW
  CANCELLED
}

enum QueueCancelReason {
  REGISTERED_BY_MISTAKE
  LEFT
  DUPLICATE
  PATIENT_DELETED
}

model QueueEntry {
  id              String             @id @default(uuid())
  clinicDayId     String
  clinicDay       ClinicDay          @relation(fields: [clinicDayId], references: [id], onDelete: Restrict)
  patientId       String
  patient         Patient            @relation(fields: [patientId], references: [id], onDelete: Restrict)
  broughtById     String             // always set; defaults to the owner
  broughtBy       Person             @relation("QueueEntryBroughtBy", fields: [broughtById], references: [id], onDelete: Restrict)
  turnNumber      Int                // spoken handle, per day, never reused
  sortKey         Int                // order inside its group; NOT unique (swaps, §4)
  isEmergency     Boolean            @default(false)
  reasons         VisitReason[]      @default([])
  note            String?
  status          QueueStatus        @default(WAITING)
  arrivedAt       DateTime           @default(now()) @db.Timestamptz(3)
  calledAt        DateTime?          @db.Timestamptz(3)
  calledById      String?
  startedAt       DateTime?          @db.Timestamptz(3)
  startedById     String?
  closedAt        DateTime?          @db.Timestamptz(3) // DONE / NO_SHOW / CANCELLED time
  noShowAuto      Boolean            @default(false)
  cancelReason    QueueCancelReason?
  clientRequestId String?            @unique // idempotency key (§8)
  createdById     String
  updatedAt       DateTime           @updatedAt @db.Timestamptz(3)
  visit           Visit?
  events          QueueEvent[]

  @@unique([clinicDayId, turnNumber])
  @@index([clinicDayId, status])
  @@index([patientId, arrivedAt(sort: Desc)])
  @@index([broughtById])
  @@map("queue_entries")
}

enum QueueEventType {
  CREATED
  CALLED
  STARTED
  RELEASED
  FINISHED
  NO_SHOW
  REINSTATED
  CANCELLED
  RESTORED
  MOVED_UP
  MOVED_DOWN
  MOVED_TOP
  EMERGENCY_ON
  EMERGENCY_OFF
  EDITED
}

/// Append-only history for S6 («Subida por Ana R., 9:40») and audit. One insert per mutation.
model QueueEvent {
  id      String         @id @default(uuid())
  entryId String
  entry   QueueEntry     @relation(fields: [entryId], references: [id], onDelete: Cascade)
  type    QueueEventType
  actorId String?        // null = system (end-of-day sweep)
  at      DateTime       @default(now()) @db.Timestamptz(3)

  @@index([entryId, at])
  @@map("queue_events")
}

/// Minimal hand-off target; the consultation spec adds clinical columns. Hard-deleted on «release».
model Visit {
  id           String     @id @default(uuid())
  patientId    String
  patient      Patient    @relation(fields: [patientId], references: [id], onDelete: Restrict)
  queueEntryId String     @unique
  queueEntry   QueueEntry @relation(fields: [queueEntryId], references: [id], onDelete: Restrict)
  createdAt    DateTime   @default(now()) @db.Timestamptz(3)
  createdById  String

  @@index([patientId, createdAt(sort: Desc)])
  @@map("visits")
}

// + Appointment, AppointmentStatus, MedicalRecord exactly as today.
```

**Migration.** Regenerate init; the PO confirmed auth has no migrations.
1. `rm -rf prisma/migrations/20260720182624_init`
2. `prisma migrate dev --name init --create-only`
3. Prepend `CREATE EXTENSION IF NOT EXISTS pg_trgm;` to the generated SQL.
4. `prisma migrate dev`

Every developer then runs `prisma migrate reset`. Without the `postgresqlExtensions` preview, Prisma doesn't
diff extensions, so the hand-added line causes no drift.

## 2. Owner and «quién lo trae hoy»

- **Owner.** `Patient.ownerId` is required. It's set at the first registration and changed only by an
  expediente edit (out of scope).
- **Who brought it.** `QueueEntry.broughtById` is **always** stored, even when it equals the owner, so a
  later owner change can't rewrite history. The DTO exposes `broughtBy: null` when it equals the current
  owner.
- **Choosing the companion.** «Otra persona» either picks an existing `Person` (from a search) or creates
  one inline, with the same dedupe rules as the owner.
- **No M:N link table.** The expediente's past bringers are
  `SELECT DISTINCT "broughtById" FROM queue_entries WHERE "patientId"=$1`, minus the owner. Search reaches a
  pet through its owner **or** any past bringer (§7).
- **Person dedupe** (owner and companion alike):
  - **DUI** is hard: 409 `DUI_TAKEN` with `{ person }`, and the client offers «Usar a …». A soft-deleted
    match is restored instead.
  - **Phone** is soft: 409 `POSSIBLE_DUPLICATE_PERSON` with candidates, unless `confirmNotDuplicate`.
- **Patient dedupe** on submit (flows-v1 §4.4): there are two triggers.
  - Same owner, same `nameNorm` and same species.
  - `word_similarity(name) ≥ 0.6` on the pet name together with a matching owner surname.

  Either one returns 409 `POSSIBLE_DUPLICATE_PATIENT` with `{ candidates ≤ 3 }`, unless
  `confirmNotDuplicate`.

## 3. Expediente number

- **Canonical form.** It's computed in `src/modules/patients/file-number.ts` (isomorphic, shared by form and
  server):

  ```ts
  s.normalize('NFKC').replace(/[‐-―−]/g, '-').trim().replace(/\s+/g, ' ').toUpperCase()
  ```

  The PO's rules are trim, collapse spaces and uppercase. NFKC and dash folding are added because phone
  keyboards turn `-` into `–`. After canonicalising, it must be 1–20 characters with no control characters.
- **Case-insensitive uniqueness.** Only the canonical (uppercased) form is ever stored, under a plain
  `@unique`. Every write and every lookup canonicalises first: create, edit, availability check and search.
  A repository test asserts that non-canonical input is rejected.
- **Auto mode.** The form sends `fileNumber: null` when the suggestion is left untouched. Allocation runs
  just before the patient insert:
  1. Bump the counter for the clinic-local year:
     ```sql
     INSERT INTO file_number_counters (year, "lastValue") VALUES ($y, 1)
     ON CONFLICT (year) DO UPDATE SET "lastValue" = file_number_counters."lastValue" + 1
     RETURNING "lastValue";
     ```
  2. While `'<y>-<n>'` already exists in `patients` (a manual number, possibly soft-deleted), run
     `UPDATE … SET "lastValue" = "lastValue" + 1 RETURNING` again. Cap this at 50 attempts.

  Concurrency is handled at two levels:
  - The counter row lock serialises auto allocations, and a rollback undoes the bump, so auto numbers have no
    gaps.
  - A concurrent **manual** insert of the same string trips P2002 on `fileNumber`. In auto mode the service
    retries the whole transaction once, and the retry skips the number. In manual mode the user gets 409
    `FILE_NUMBER_TAKEN`.
- **Suggestion.** `GET /api/patients/next-file-number` returns `{ suggested }`. It runs the same skip loop
  read-only and reserves nothing. S4 always shows the number actually assigned.
- **Availability check.** `GET /api/patients/file-number-availability?value=…` returns
  `{ canonical, available, retired, patient? }`. `retired` is true when the holder is soft-deleted.
  `patient` is `{ id, name, ownerName }` when the holder is live.
- **Edit later.** `PATCH /api/patients/:id/file-number`. P2002 maps to `FILE_NUMBER_TAKEN`.

## 4. Queue ordering

The order is `isEmergency DESC, sortKey ASC, turnNumber ASC`, over today's WAITING and CALLED entries. CALLED
rows keep their place.

- **Day lock.** Every order-sensitive mutation begins with the same statement: enqueue, call-next, move,
  emergency toggle, reinstate and restore.
  ```sql
  INSERT INTO clinic_days (id, date) VALUES ($uuid, $today::date)
  ON CONFLICT (date) DO UPDATE SET date = EXCLUDED.date RETURNING id, "lastTurnNumber";
  ```
  - It creates the day and row-locks it in one round trip. `$today` is a `'YYYY-MM-DD'` string, never a JS
    `Date`.
  - Raw SQL must supply the `id` itself (`crypto.randomUUID()`). Prisma's `@default(uuid())` is
    client-side only.
  - Contention is a few phones, and each lock is held for milliseconds.
- **Enqueue.** `turnNumber = lastTurnNumber + 1` (written back to the day), and
  `sortKey = coalesce(max(sortKey), 0) + 1` for the day, which gives arrival order.
- **Subir / Bajar.** Swap `sortKey` with the adjacent active row in the same group.
  - The body carries `expectedNeighborId`, the row the user saw. If the current neighbour differs, the
    response is 409 `QUEUE_ORDER_CHANGED` with the snapshot, and flows-v1 §7.2 says re-fetch without retry.
  - The swap is two updates under the day lock, so neither `version` nor fractional keys are needed.
  - `sortKey` can't be unique: a non-deferrable unique fails on the first half of a swap.
- **Pasar al frente.** `sortKey = min(group) − 1`. It's an absolute intent, so no check is needed.
- **Emergencia.** PATCH `isEmergency`. `sortKey` is untouched, so «Quitar emergencia» returns the entry to
  its arrival place. Moves never cross groups.
- **Llamar siguiente.** Under the day lock, the head is the first WAITING row in this order.
  - If it differs from `expectedEntryId`, the response is 409 `QUEUE_HEAD_CHANGED` with `{ head }`
    (flows-v1 §7.4). Otherwise the head is CAS-updated to CALLED.
  - There's **no `SKIP LOCKED`**: it would skip the real head whenever any other transaction (a note edit,
    for example) holds that row, and so call out of order.
- **Reinstate / restore.** These keep `sortKey` and `isEmergency`, so the entry returns to its original
  place (flows-v1 §8–9).

## 5. State machine, undo, day close

```ts
// src/modules/queue/constants.ts — values are the generated QueueStatus enum members
export const QUEUE_TRANSITIONS = {
  WAITING:         [CALLED, IN_CONSULTATION, NO_SHOW, CANCELLED],
  CALLED:          [WAITING, IN_CONSULTATION, NO_SHOW, CANCELLED],  // WAITING = «Devolver a la cola»
  IN_CONSULTATION: [DONE, WAITING],                                 // WAITING = «release» (mis-tap)
  DONE:            [],
  NO_SHOW:         [WAITING],                                       // «Reintegrar», same day only
  CANCELLED:       [WAITING],                                       // «Restaurar», same day only
} as const satisfies Record<QueueStatus, readonly QueueStatus[]>
```

**5.1 CAS.** Every transition is `updateMany({ where: { id, status: { in: from } } })` plus one
`QueueEvent` insert in the same transaction.
- `count === 0` with the row already in the target status (a replay after a lost response) is a **success**
  and returns the current entry.
- Otherwise the response is 409 `INVALID_TRANSITION` with `{ status, by }`.
- Moving out of a past day returns 409 `NOT_TODAY`.

**5.2 Start / release.** `start` runs in one transaction:
1. Lock the patient: `SELECT … FROM patients WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE`. If the row is
   missing, return `PATIENT_DELETED`.
2. CAS the entry to IN_CONSULTATION.
3. `visit.create({ patientId, queueEntryId })`.

It returns `{ entry, href }`, and the client navigates only on success. `release` (IN_CONSULTATION →
WAITING) is allowed for the starter or `QUEUE_MANAGE` and hard-deletes the empty Visit. A replayed `start`
finds the Visit through `queueEntryId` and returns the same `href`.

**5.3 Undo.**
- **Arrival.** Cancel the entry. «Deshacer» / «Restaurar» send `restore`.
- **Patient registered by mistake.** `DELETE /api/patients/:id` runs in one transaction:
  1. Lock the patient with `FOR UPDATE`.
  2. If any `Visit` or `MedicalRecord` exists, return 409 `PATIENT_HAS_VISITS`.
  3. Cancel its active entries with reason `PATIENT_DELETED`.
  4. Set `deletedAt` / `deletedById`.
  5. Soft-delete the owner, using the same `now` value, if they have no other live patient and no other
     entry.

  The number stays taken.
- **Undoing that delete.** `POST /api/patients/:id/restore` (deleter only, same clinic day) reverses it:
  - It clears `deletedAt` on the patient.
  - It also clears it on the owner when `owner.deletedAt` equals the patient's.
  - It restores today's entries cancelled with `PATIENT_DELETED`.
- **Race with start.** Start's `FOR SHARE` (step 1 of 5.2) conflicts with delete's `FOR UPDATE`, so the two
  serialise. A plain FK check takes only `KEY SHARE`, which doesn't conflict with an update of `deletedAt`;
  without the explicit lock, a Visit could be created for a deleted patient. Enqueue takes the same
  `FOR SHARE`.
- **Lock order** everywhere: advisory key → patient → file-number counter → clinic_day → queue_entry.

**5.4 End-of-day auto no-show, no cron.** `queueService.closePastDays(today)`:
```sql
WITH past AS (SELECT id FROM clinic_days WHERE date < $today::date AND "closedAt" IS NULL FOR UPDATE),
     upd  AS (UPDATE queue_entries SET status='NO_SHOW', "closedAt"=now(), "noShowAuto"=true
              WHERE "clinicDayId" IN (SELECT id FROM past) AND status IN ('WAITING','CALLED'))
UPDATE clinic_days SET "closedAt"=now() WHERE id IN (SELECT id FROM past);
```
- **Cost.** It's idempotent and a no-op after the first run (one indexed probe).
- **Where it runs.** In `after()` from `GET /api/queue`, and inline before an enqueue.
- **Reads don't depend on it,** because they filter by today's day. Stats code must call it first.
- **IN_CONSULTATION rows** from earlier days are left alone and listed in the snapshot as
  `openFromPreviousDays` (flows-v1 §9.3).
- **Cron.** flows-v1 §9.3's Vercel cron is unnecessary and dropped (PO: no cron).

## 6. API

All routes go through `route({ permission, body, handler })`. Errors take the form
`{ error: { code, message, fields?, details? } }`, and the client maps `code` to Spanish through
`ERROR_COPY satisfies Record<ErrorCode, string>`. Every response sends `Cache-Control: no-store`.

| Method / path | Permission | Success | Errors (409 unless noted) |
|---|---|---|---|
| `POST /api/arrival/search` | `ARRIVAL_REGISTER` | `searchResult` (§7) | 400 |
| `GET /api/patients/next-file-number` | `ARRIVAL_REGISTER` | `{ suggested }` | — |
| `GET /api/patients/file-number-availability` | `ARRIVAL_REGISTER` | see §3 | 400 |
| `POST /api/arrivals` | `ARRIVAL_REGISTER` | 201 `arrivalResult`; 200 on replay | `DUPLICATE_ACTIVE`, `PATIENT_DELETED`, `DUI_TAKEN`, `POSSIBLE_DUPLICATE_PERSON`, 422 `IDEMPOTENCY_KEY_REUSED` |
| `POST /api/arrivals/new-patient` | `ARRIVAL_REGISTER` | 201 `arrivalResult & { patient }`; 200 on replay | `FILE_NUMBER_TAKEN`, `DUI_TAKEN`, `POSSIBLE_DUPLICATE_PERSON`, `POSSIBLE_DUPLICATE_PATIENT`, 422 `IDEMPOTENCY_KEY_REUSED` |
| `PATCH /api/patients/:id/file-number` | `PATIENT_EDIT` | `{ id, fileNumber }` | `FILE_NUMBER_TAKEN`, 404 |
| `DELETE /api/patients/:id` | `PATIENT_DELETE` | 204 | `PATIENT_HAS_VISITS` |
| `POST /api/patients/:id/restore` | `PATIENT_DELETE` | `{ patient }` | `NOT_TODAY`, 403 |
| `GET /api/queue` | `QUEUE_VIEW` | `queueSnapshot` | — |
| `POST /api/queue/call-next` | `QUEUE_ATTEND` | `{ entry }` (body `{ expectedEntryId }`) | `QUEUE_HEAD_CHANGED`, 404 `QUEUE_EMPTY` |
| `POST /api/queue/entries/:id/:action` | see below | `{ entry, href? }` | `INVALID_TRANSITION`, `NOT_TODAY`, `PATIENT_DELETED`, 403 |
| `POST /api/queue/entries/:id/move` | `QUEUE_REORDER` | `{ snapshot }` | `QUEUE_ORDER_CHANGED` (+ snapshot) |
| `PATCH /api/queue/entries/:id` | `QUEUE_REORDER` for `isEmergency`, otherwise `QUEUE_ATTEND` | `{ entry }` | `NOT_TODAY`, 404 |

**`:action` routes.** One `[action]/route.ts` validates `:action` against
`QUEUE_ACTION = { call, start, release, finish, 'no-show', reinstate, cancel, restore }`.
- `cancel` takes `{ reason?: QueueCancelReason }`.
- `release` and `cancel` of another user's start need `QUEUE_MANAGE`.
- Every other action needs `QUEUE_ATTEND`.

```ts
const personInput = z.object({
  firstNames: z.string().trim().min(1).max(80), lastNames: z.string().trim().max(80),  // flows-v1: companion apellidos optional
  phone: phoneSchema.nullable(), dui: duiSchema.optional(), email: z.email().optional(), address: z.string().max(200).optional(),
  confirmNotDuplicate: z.boolean().default(false),
})
const ownerInput = personInput.extend({ lastNames: z.string().trim().min(1).max(80) })  // phone null ⇔ «No tiene teléfono»
const personRef = <T extends z.ZodType>(p: T) => z.union([z.object({ personId: z.uuid() }), z.object({ newPerson: p })])
const visitFields = {
  clientRequestId: z.uuid(),
  reasons: z.array(z.enum(VisitReason)).max(6).default([]), note: z.string().trim().max(280).optional(),
  isEmergency: z.boolean().default(false), broughtBy: personRef(personInput).optional(),   // omitted ⇒ owner
}
const enqueueInput = z.object({ ...visitFields, patientId: z.uuid(), allowDuplicate: z.boolean().default(false) })
const patientInput = z.object({
  fileNumber: z.string().nullable(),                                     // null ⇒ auto (§3)
  name: z.string().trim().min(1).max(60), species: z.enum(PatientSpecies), speciesOther: z.string().trim().max(40).optional(),
  sex: z.enum(PatientSex), reproductiveStatus: z.enum(ReproductiveStatus).optional(),
  breed: z.string().max(60).optional(), color: z.string().max(60).optional(), temperament: z.string().max(120).optional(),
  birth: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('date'), date: z.iso.date() }),
    z.object({ kind: z.literal('approx'), value: z.int().min(0).max(30), unit: z.enum(['YEARS', 'MONTHS']) }),
    z.object({ kind: z.literal('underOneMonth') }),
  ]).optional(),
  confirmNotDuplicate: z.boolean().default(false),
}).refine(p => (p.species === PatientSpecies.OTHER) === !!p.speciesOther, { path: ['speciesOther'] })
const registerNewInput = z.object({ ...visitFields, owner: personRef(ownerInput), patient: patientInput })
const userRef = z.object({ id: z.string(), displayName: z.string() })
const queueEntryDto = z.object({
  id: z.uuid(), turnNumber: z.int(), position: z.int().nullable(), status: z.enum(QueueStatus),
  isEmergency: z.boolean(), reasons: z.array(z.enum(VisitReason)), note: z.string().nullable(),
  arrivedAt: z.iso.datetime(), calledAt: z.iso.datetime().nullable(), startedAt: z.iso.datetime().nullable(),
  patient: z.object({ id: z.uuid(), name: z.string(), fileNumber: z.string(), species: z.enum(PatientSpecies), sex: z.enum(PatientSex), isFirstVisit: z.boolean() }),
  owner: z.object({ id: z.uuid(), displayName: z.string(), phoneMasked: z.string().nullable() }),
  broughtBy: z.object({ id: z.uuid(), displayName: z.string() }).nullable(),     // null ⇔ the owner
  calledBy: userRef.nullable(), startedBy: userRef.nullable(), createdBy: userRef,
  timesToday: z.int(),                                                           // «2.ª vez hoy»
})
const arrivalResult = z.object({ entry: queueEntryDto })
const queueSnapshot = z.object({
  clinicDate: z.iso.date(), serverNow: z.iso.datetime(),
  active: z.array(queueEntryDto),                        // WAITING + CALLED, display order, position = index + 1
  inConsultation: z.array(queueEntryDto), noShow: z.array(queueEntryDto),
  done: z.array(queueEntryDto), cancelled: z.array(queueEntryDto),   // ≤ 80 rows/day: no pagination
  openFromPreviousDays: z.array(queueEntryDto),
})
```
The entry history for S6 comes from `GET /api/queue/entries/:id/events`, which returns
`[{ type, actor: userRef | null, at }]`. It's fetched lazily when the sheet opens.

**Duplicate warning (not a constraint).** Under the day lock, enqueue looks for today's entries for the
patient in WAITING, CALLED or IN_CONSULTATION. If there are any and `allowDuplicate` is false, it returns
409 `DUPLICATE_ACTIVE` with `{ entries: [{ id, turnNumber, status }] }`. «Agregar otra vez» resends the
**same** `clientRequestId` with `allowDuplicate: true`. Search rows pre-warn through `todayEntries`.

**Idempotency.**
- **Creates.** Each create transaction starts with `SELECT pg_advisory_xact_lock(hashtext($clientRequestId))`,
  which is transaction-scoped and works through Neon's transaction pooler. It then looks the key up in
  `queue_entries`:
  - Same `patientId`: return the stored result with **200**. For new-patient, a replay matches on the key
    alone.
  - Different patient: 422 `IDEMPOTENCY_KEY_REUSED`.

  Taking the lock first stops a concurrent replay from failing early on `DUI_TAKEN` or `FILE_NUMBER_TAKEN`.
- **Queue actions** are idempotent by target state (5.1).
- **`move`** is guarded by `expectedNeighborId`, and `call-next` by `expectedEntryId`.
- **`top` and PATCH** are idempotent by construction.

flows-v1 §11.1's 24 h per-intent key store is therefore unnecessary.

**Transactions.** Use `prisma.$transaction(fn, { maxWait: 5_000, timeout: 10_000 })`; the defaults (2 s and
5 s) are too tight for a Neon cold start. Create the adapter with
`new PrismaPg({ connectionString: pooledUrl, max: 3 })`.

## 7. Search — `POST /api/arrival/search`

The query is PII, so it's never placed in a URL or a log; Sentry gets only `{ kind, count }`. The server
canonicalises `q` and then tries every interpretation that fits, merging the results:

| Input | Kind | Match |
|---|---|---|
| any | file number | `fileNumber = canonical(q)` (unique index). Rank 1.0. |
| `\d{8}-?\d`, check digit valid | DUI | `people.dui = digits` exact. **No prefix search**: it would allow enumeration and defeat the masking. |
| 8 digits, optionally with `+503` | phone | `people.phone = d` |
| 4–7 digits | phone (partial) | `phone LIKE '%'‖d‖'%'`. A sequential scan is fine below 20k rows. |
| contains `@` | email | `email LIKE lower(q)‖'%'` |
| ≥ 2 chars with a letter | text | data-model §7 ranking. Person side = owner ∪ past bringers. |

**Text search details.**
- **Candidates:** patients whose `nameNorm` matches, plus patients owned by a person in `per_c`, plus
  patients with an entry whose `broughtById` is in `per_c`.
- **Settings:** `SET LOCAL pg_trgm.word_similarity_threshold = 0.45` in the same short transaction.
- **Limits:** 15 patients and 5 people. Soft-deleted rows are excluded.

`patientHit` (ux §2.5 anatomy):
- `{ id, fileNumber, name, species, speciesOther, sex, breed, ageLabelMonths, isAgeEstimated, lastVisitAt }`
- `owner: { id, displayName, phoneMasked, duiMasked }`
- `matchedOn[]` and `matchedPerson`, filled when a companion matched («Lo trajo antes: José Martínez»)
- `todayEntries: [{ id, turnNumber, status, createdBy }]`

`personHit` covers people with no matching patient («Nueva mascota para …»).

**Masking.**
- `duiMasked` is `········-4` (check digit only), and only when the DUI is what matched (flows-v1 §2).
- `phoneMasked` is `••••-5512`.
- Full values appear only in the expediente.

**DUI check digit.** `d₉ = (10 − (Σᵢ₌₁..₈ dᵢ·(10−i)) mod 10) mod 10`. `duiSchema` accepts input with or
without the hyphen and stores 9 digits.

## 8. Network: polling, retries, loading

- **Queue polling.**
  - `useQuery(['queue','today'])` with `refetchInterval: 5_000` and `refetchIntervalInBackground: false`.
  - Refetch on focus and on reconnect; `staleTime: 2_000`; `placeholderData: keepPreviousData`.
  - After each mutation, `setQueryData` from the returned snapshot or entry, then invalidate.
  - The RSC page prefetches into a `HydrationBoundary`.
  - Wait times come from one `useNow(30_000)`, corrected with `serverNow`.
  - flows-v1 §7.3's "hold reorders while interacting" is purely client-side.
- **api-client.** Every call uses `AbortSignal.any([signal, AbortSignal.timeout(15_000)])`, and responses
  are Zod-parsed with the DTO schemas. Failures become a `NetworkError` (timeout or offline) or an
  `ApiError(code, status)`.
- **Retries** follow flows-v1 §11.1:
  - GETs retry twice on `NetworkError` or 5xx (1 s, then 3 s).
  - Mutations never auto-retry. While offline, only `arrivals` and `arrivals/new-patient` are held in
    TanStack's paused-mutation queue (`networkMode: 'online'`) and replayed on reconnect.
  - Queue actions are disabled offline.
  - Every mutation is safe to resend by hand («Reintentar») thanks to §6 idempotency.
- **Keys survive reloads.** The `clientRequestId` is created when the sheet or form mounts and is stored
  with the Formik draft in `sessionStorage`. It's cleared on 2xx.
- **Loading.** The timing ladder (flows-v1 §11.1: 300 ms → 4 s «lenta» → 15 s abort) is driven by
  `isPending` plus one shared `useElapsed` hook. A `ConnectivityBanner` uses `onlineManager`.
- **Deferred:** ETag/304 (the snapshot for 80 rows is about 25 KB gzip; revisit if it exceeds that), the
  outbox, and PWA.

## 9. Routes: Spanish URLs, English code

| URL | Folder | Main components |
|---|---|---|
| `/llegada` | `src/app/(clinic)/llegada/page.tsx` | `ArrivalSearch`, `AttachSheet`, `NewPatientForm`, `ArrivalConfirmation` |
| `/cola` (`?ver=…` per flows-v1 §1) | `src/app/(clinic)/cola/page.tsx` | `QueueBoard`, `QueueEntryRow`, `QueueEntrySheet`, `CallNextBar` |
| `/pacientes/[patientId]?visita=<visitId>` | `src/app/(clinic)/pacientes/[patientId]/page.tsx` | `PatientRecordPlaceholder` |

`src/lib/routes.ts` is the only code file that contains the Spanish segments:
```ts
export const ROUTES = {
  arrival: '/llegada', queue: '/cola',
  patientRecord: (id: string, o?: { visitId?: string }) => `/pacientes/${id}${o?.visitId ? `?visita=${o.visitId}` : ''}`,
} as const
```
API paths stay English: they're code, and users never see them. The modules are:
- `people` (replaces `owners`)
- `patients` (plus `file-number.ts`)
- `queue` (ClinicDay, QueueEntry, QueueEvent, transitions, ordering)
- `visits` (the stub)
- `arrival` (orchestration only: search, enqueue and register-new)

## 10. Cross-cutting fixes these flows need

- **Prisma generate.** Add `"postinstall": "prisma generate"`; otherwise the Vercel build fails, because the
  client is gitignored.
- **Env**, all through `EnvConfigService`:
  - `DATABASE_URL`: pooled, used at runtime.
  - `DATABASE_URL_UNPOOLED`: used by `prisma.config.ts`.
  - `AUTH_DEV_STUB`: throws if set in production.
- **Clinic date.** `clinicToday()` returns `'YYYY-MM-DD'` via
  `Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' })`. It reaches SQL as `$1::date` or as
  `new Date(\`${d}T00:00:00Z\`)`, never as a local `Date`.
- **Estimated birth date.** The approximate-age arithmetic follows flows-v1 §4.2 on that date.
- **Enum imports.** Client code imports enums from `@/generated/prisma/enums`, which is isomorphic, never
  from `/client`. Zod uses `z.enum(PrismaEnum)`.
- **Theme.** Per flows-v1 §11.2, the root layout reads the `tema` cookie with `await cookies()`. That makes
  every page dynamic, which is acceptable because all of them are authenticated.
- **Permissions.** Defined on the arch §8 seam: `ARRIVAL_REGISTER`, `QUEUE_VIEW`, `QUEUE_ATTEND`,
  `QUEUE_REORDER`, `QUEUE_MANAGE`, `PATIENT_EDIT`, `PATIENT_DELETE`. In v1 all of them map to every
  authenticated role (PO), and auth narrows them later.
- **Error codes:**
  - General: `VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`.
  - People and patients: `DUI_TAKEN`, `POSSIBLE_DUPLICATE_PERSON`, `POSSIBLE_DUPLICATE_PATIENT`,
    `FILE_NUMBER_TAKEN`, `PATIENT_DELETED`, `PATIENT_HAS_VISITS`.
  - Queue: `DUPLICATE_ACTIVE`, `IDEMPOTENCY_KEY_REUSED`, `INVALID_TRANSITION`, `QUEUE_ORDER_CHANGED`,
    `QUEUE_HEAD_CHANGED`, `QUEUE_EMPTY`, `NOT_TODAY`.

## 11. Tests for the risky parts

**Unit**
- `canonicalFileNumber`
- DUI check digit, with and without the hyphen
- `classifyQuery`
- Approximate age → `birthDate`
- `QUEUE_TRANSITIONS`
- The order comparator
- Exhaustiveness of the copy catalogs

**Integration** (real Postgres, concurrency via `Promise.all`)
- 10 parallel auto registrations produce `2026-1…10` with no gaps.
- A manual `2026-3` is skipped by the auto allocator.
- A manual and an auto registration racing for the same string: one wins, and the auto one retries.
- `2026-a` vs `2026-A` → `FILE_NUMBER_TAKEN`.
- A deleted patient's number is never reissued.
- The same `clientRequestId` sent twice concurrently → one row, both responses 2xx.
- `DUPLICATE_ACTIVE`, then `allowDuplicate`.
- 3 parallel `call-next` calls while a 4th transaction holds the head row → served strictly in order.
- A stale `expectedNeighborId` → 409.
- Delete racing start → never a Visit on a deleted patient.
- `closePastDays` is idempotent.

**E2E** (Playwright against `next build && next start`, `AUTH_DEV_STUB=true`; projects `phone` Pixel 7,
`tablet` iPad Mini, `desktop`)
- Flow 1 with an existing patient and with a new one.
- Queue sync between two contexts.
- A start conflict.
- Offline submit → exactly one entry.
- Theme toggle.

## 12. Build plan (one PR each, Conventional Commit titles)

**Phase 0 — groundwork** (doesn't depend on auth)
1. `build: add postinstall prisma generate, server-only, vitest and test scripts`
2. `feat(config): add EnvConfigService with pooled/unpooled database URLs and auth stub flag`
3. `feat(lib): add clinic clock, text normalizers, DUI/phone helpers and canonicalFileNumber`
4. `feat(lib): add error codes, DomainError, route() wrapper and api-client with timeouts`
5. `feat(auth): add getCurrentUser/can seam with a dev stub that throws in production`

**Phase 1 — data**
6. `refactor(db)!: regenerate init with people, patient fields, file numbers, queue, events and visits`
7. `refactor(people): replace owners module with people and DUI/phone dedupe`
8. `feat(patients): allocate YYYY-n file numbers with manual override and availability check`
9. `chore(db): add seed with colliding pet names, shared owners and paper file numbers`

**Phase 2 — Flow 1 backend**
10. `feat(arrival): add classified search endpoint with masked DUI and phone`
11. `feat(queue): add idempotent enqueue with day lock, turn numbers and duplicate warning`
12. `feat(arrival): add register-new-patient endpoint in a single transaction`
13. `feat(patients): add file-number edit and soft delete/restore guarded by visits`

**Phase 3 — UI foundation + Flow 1 UI**
14. `style: add SCSS tokens, mixins and system/light/dark theme`
15. `feat(app): add responsive shell, Spanish routes, es catalogs and QueryClient defaults`
16. `feat(arrival): add search screen with loading, slow and offline states`
17. `feat(arrival): add attach sheet with brought-by, motivo chips and emergency switch`
18. `feat(arrival): add new-patient form with file number, approximate age and draft persistence`
19. `feat(arrival): add confirmation with turn number and persistent undo`

**Phase 4 — Flow 2**
20. `feat(queue): add snapshot endpoint and lazy end-of-day no-show`
21. `feat(queue): add call-next and entry actions with CAS, events and hand-off visit`
22. `feat(queue): add move up/down/top and emergency pinning`
23. `feat(queue): add queue board with 5 s polling, entry sheet and status views`
24. `feat(patients): add expediente placeholder as the hand-off target`
25. `test(e2e): cover arrival and queue on phone, tablet and desktop`

**Phase 5 — hardening**
26. `feat(app): add connectivity banner and paused arrival mutations`
27. `chore(observability): wire Sentry without PII`
28. `feat(arrival): add «Anotar sin buscar» placeholder entries` (makes `patientId` nullable and adds
    placeholder fields)

## 13. Open questions (round 3)

1. **Do paper numbers that look like the suggestion count as taken, and is `2026-17` the final format?**
   *Default:* yes to both. The allocator skips any existing exact match, so a paper `2026-17` makes the
   next suggestion `2026-18`. This blocks slice 8.
2. **Leading zeros on manual numbers: are `2026-007` and `2026-7` the same expediente?**
   *Default:* no. They're kept distinct, because the PO's sanitisation stops at case and spaces, and the
   availability check shows the near match as a warning. If the PO says yes, the canonical form must also
   strip zeros, and it's cheaper to decide that before any number is stored.
3. **May the person who started a consultation send it back to the queue (`release`)?**
   *Default:* yes, while the Visit is still empty. Without it, a mis-tap on «Iniciar atención» can't be
   undone, which contradicts "fully undoable".
