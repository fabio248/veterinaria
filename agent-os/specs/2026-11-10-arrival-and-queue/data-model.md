# Data design: Arrival registration (Flow 1) and Queue (Flow 2)

Author: database design pass. Scope: Prisma schema, migrations, search, numbering, queue state.
Basis: `prisma/schema.prisma`, `prisma/migrations/20260720182624_init`, `src/modules/{owners,patients}`,
`agent-os/product/discovery/*`, `agent-os/standards/typed-constants.md`, brief.

Stack facts that shape the design: Prisma **7.8** (`prisma-client` generator, `@prisma/adapter-pg`),
PostgreSQL 17 locally (docker) and **Neon** in prod (pooled, transaction mode), Vercel servers on UTC,
clinic on `America/El_Salvador` (UTC-6, no DST).

Data volume, for perspective: a $1 clinic open two mornings a week sees maybe 30-80 patients per day.
That's roughly 5-20k patients and 10k visits a year. Every query here would run fine without an
index. The indexes are there so typing feels instant over a slow phone connection, not because the
scale needs them.

---

## 1. Decisions at a glance

| Topic | Decision |
|---|---|
| Owner | Replaced by **`Person`** (table `people`). Covers owners and whoever brings the animal. UI copy says "responsable". |
| Names | `firstName` + `lastName`, both required. Salvadoran double names/surnames go in as typed. |
| DUI | Optional, **unique when present**. Stored as 9 digits (`012345678`), shown as `01234567-8`. The check digit is validated. |
| Phones | `PersonPhone` child table (0..n per person) holding normalized 8-digit `digits`, an `isWhatsApp` flag and an `isPrimary` flag. |
| Email | Optional, stored lowercased, **not unique** (families share addresses, and a uniqueness error at the curb costs time for no benefit). |
| Pet and person | Many-to-many **`PatientPerson`** with `role` (`OWNER` / `RESPONSIBLE`) and `isPrimaryContact`. |
| Who brought it | `QueueEntry.broughtById` (required), copied to `Visit.broughtById`. If the bringer isn't linked to the pet yet, they get **auto-linked** as `RESPONSIBLE`, so the next search by their name finds the pet. |
| Expediente number | `Patient.fileNumber`, format `<prefix>-<YY>-<seq4>` (e.g. `C-26-0134`), **per species and per year** sequence, **assigned when the patient is created**, immutable afterwards. |
| Number generation | Counter table `file_number_counters` and an atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING` in the same transaction as the patient insert. No gaps, safe under concurrent inserts. |
| Queue day | **`ClinicDay`** row per calendar date (clinic timezone), created lazily on the first enqueue. It holds the per-day ticket counter and the open/closed state. |
| Queue entry | `QueueEntry` with status machine `WAITING → CALLED → IN_CONSULTATION → DONE` (+ `NO_SHOW`, `CANCELLED`), plus triage, `reasons VisitReason[]`, `ticketNumber`, `arrivedAt` and the audit ids for each transition. |
| Ordering | **Computed, not stored**: `triage` (enum declared `RED, YELLOW, GREEN`) ASC, then `arrivedAt` ASC. No position column. |
| Hand-off | "Iniciar atención" moves the entry to `IN_CONSULTATION` and creates a **`Visit`** stub (`queueEntryId @unique`) in one transaction. The clinical columns are added later by the consultation spec. |
| Appointment / MedicalRecord | **Delete both.** No scheduling exists; `Visit` replaces MedicalRecord. |
| Init migration | **Regenerate it** (there's no production data), unless the auth workstream already built a migration on top of it. See §9. |
| Search | App-maintained normalized columns (`nameNorm`, digits, lowercased email) with **GIN `gin_trgm_ops`** indexes declared in Prisma. The query is classified first (DUI / phone / file no. / email / text) and text is ranked by token-wise `word_similarity`. |
| Accents | Normalized **in TypeScript** (NFD + strip diacritics) on write and on query, so the `unaccent` extension isn't needed. Only `pg_trgm` is required. |
| Soft delete | `deletedAt` on `Person`, `Patient`, `Visit`. Link rows and phones are hard-deleted (the history lives in `broughtById`). Queue entries are never deleted; they get `CANCELLED`. |
| Audit | `createdById` / `updatedById` on mutable entities, plus per-transition `…ById` on `QueueEntry`. These are plain UUID columns until the auth `User` model lands (§8). |

---

## 2. Prisma schema (proposed `prisma/schema.prisma`)

This replaces the whole file. `Owner`, `Appointment` and `MedicalRecord` are removed.

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

// ─────────────────────────────── People (responsables) ───────────────────────────────

model Person {
  id        String  @id @default(uuid(7))
  firstName String
  lastName  String
  /// lower(unaccent(firstName + " " + lastName)), collapsed whitespace. Maintained by the
  /// people service via `normalizeText()`; never written by hand. Search column.
  nameNorm  String
  /// 9 digits, no hyphen ("012345678"). Displayed as "01234567-8". Unique when present
  /// (Postgres allows many NULLs). Uniqueness includes soft-deleted rows: re-registering
  /// a deleted DUI restores the row instead of creating a new one.
  dui       String? @unique @db.Char(9)
  /// Lowercased, trimmed. Not unique.
  email     String?
  address   String?
  notes     String?

  createdAt   DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @db.Timestamptz(3)
  deletedAt   DateTime? @db.Timestamptz(3)
  createdById String    @db.Uuid
  updatedById String?   @db.Uuid

  phones          PersonPhone[]
  patients        PatientPerson[]
  broughtEntries  QueueEntry[]    @relation("QueueEntryBroughtBy")
  broughtVisits   Visit[]         @relation("VisitBroughtBy")

  @@index([nameNorm(ops: raw("gin_trgm_ops"))], type: Gin)
  @@index([email(ops: raw("gin_trgm_ops"))], type: Gin)
  @@map("people")
}

model PersonPhone {
  id         String  @id @default(uuid(7))
  personId   String
  person     Person  @relation(fields: [personId], references: [id], onDelete: Cascade)
  /// Digits only. SV numbers are stored as 8 digits ("70123456"); foreign numbers keep
  /// their country code ("15551234567"). Formatting happens in the UI.
  digits     String
  isWhatsApp Boolean @default(true)
  isPrimary  Boolean @default(false)
  createdAt  DateTime @default(now()) @db.Timestamptz(3)

  @@unique([personId, digits])
  @@index([digits(ops: raw("gin_trgm_ops"))], type: Gin)
  @@map("person_phones")
}

// ─────────────────────────────── Patients ───────────────────────────────

/// Declaration order matters only for display; prefixes live in patients/constants.ts.
enum PatientSpecies {
  DOG     // Canino          → C
  CAT     // Felino          → F
  BIRD    // Ave / Psitácido → A
  RABBIT  // Conejo          → R
  RODENT  // Roedor          → D
  OTHER   // Otro            → X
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
  id                 String             @id @default(uuid(7))
  /// Expediente number, e.g. "C-26-0134". Assigned once at creation, never changes, even
  /// if species is corrected later.
  fileNumber         String             @unique
  /// Free text from paper/Google Form backfill ("Exp. 233"), shown alongside; not unique.
  legacyFileNumber   String?
  name               String
  /// normalizeText(name). Search column.
  nameNorm           String
  species            PatientSpecies
  /// Free-text detail for BIRD/OTHER ("perico", "tortuga") — kept generic per clinic policy.
  speciesDetail      String?
  sex                PatientSex         @default(UNKNOWN)
  reproductiveStatus ReproductiveStatus @default(UNKNOWN)
  breed              String?
  color              String?
  birthDate          DateTime?          @db.Date
  /// true when birthDate was back-computed from "tiene como 3 años".
  birthDateEstimated Boolean            @default(false)
  temperament        String?
  /// First-class clinical flag, always visible. Null = not asked; "" never stored.
  allergies          String?
  photoUrl           String?

  createdAt   DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @db.Timestamptz(3)
  deletedAt   DateTime? @db.Timestamptz(3)
  createdById String    @db.Uuid
  updatedById String?   @db.Uuid

  people       PatientPerson[]
  queueEntries QueueEntry[]
  visits       Visit[]

  @@index([nameNorm(ops: raw("gin_trgm_ops"))], type: Gin)
  @@index([species])
  @@map("patients")
}

enum PersonRole {
  OWNER        // Propietario — signs consent (surgery, eutanasia)
  RESPONSIBLE  // Responsable — brings the animal, may receive results
}

model PatientPerson {
  patientId        String
  patient          Patient    @relation(fields: [patientId], references: [id], onDelete: Cascade)
  personId         String
  person           Person     @relation(fields: [personId], references: [id], onDelete: Restrict)
  role             PersonRole @default(RESPONSIBLE)
  /// Exactly one per patient (service-enforced, see §6). Receives results / WhatsApp.
  isPrimaryContact Boolean    @default(false)
  createdAt        DateTime   @default(now()) @db.Timestamptz(3)
  createdById      String     @db.Uuid

  @@id([patientId, personId])
  @@index([personId])
  @@map("patient_people")
}

/// One row per (species prefix, 2-digit year). Incremented atomically; see §4.
model FileNumberCounter {
  prefix    String @db.Char(1)
  year      Int    @db.SmallInt   // 26 for 2026
  lastValue Int

  @@id([prefix, year])
  @@map("file_number_counters")
}

// ─────────────────────────────── Queue ───────────────────────────────

/// A calendar date in America/El_Salvador on which the clinic received patients.
model ClinicDay {
  id               String    @id @default(uuid(7))
  date             DateTime  @unique @db.Date
  /// Last ticket handed out today; incremented atomically on enqueue.
  lastTicketNumber Int       @default(0)
  openedAt         DateTime  @default(now()) @db.Timestamptz(3)
  closedAt         DateTime? @db.Timestamptz(3)
  closedById       String?   @db.Uuid

  entries QueueEntry[]

  @@map("clinic_days")
}

/// Declared most-urgent first: Postgres sorts enums by declaration order, so
/// ORDER BY triage ASC = Rojo, Amarillo, Verde. DO NOT reorder.
enum TriageLevel {
  RED
  YELLOW
  GREEN
}

enum VisitReason {
  CONSULTATION     // Consulta
  EMERGENCY        // Consulta de emergencia  → suggests RED
  PRE_SURGICAL     // Consulta prequirúrgica
  VACCINATION      // Aplicación de vacunas
  DEWORMING        // Aplicación de antiparasitario
  FOLLOW_UP        // Control / Seguimiento
  SURGERY          // Cirugía
  EUTHANASIA       // Eutanasia
}

enum QueueStatus {
  WAITING
  CALLED
  IN_CONSULTATION
  DONE
  NO_SHOW
  CANCELLED
}

model QueueEntry {
  id           String        @id @default(uuid(7))
  clinicDayId  String
  clinicDay    ClinicDay     @relation(fields: [clinicDayId], references: [id])
  patientId    String
  patient      Patient       @relation(fields: [patientId], references: [id])
  broughtById  String
  broughtBy    Person        @relation("QueueEntryBroughtBy", fields: [broughtById], references: [id])

  /// Per-day arrival number (1, 2, 3…) — written on the triage card, called out loud.
  ticketNumber Int
  triage       TriageLevel
  reasons      VisitReason[]
  /// "Breve descripción del motivo" — optional at the curb.
  reasonNote   String?
  status       QueueStatus   @default(WAITING)

  arrivedAt    DateTime      @default(now()) @db.Timestamptz(3)
  calledAt     DateTime?     @db.Timestamptz(3)
  startedAt    DateTime?     @db.Timestamptz(3)
  finishedAt   DateTime?     @db.Timestamptz(3)
  cancelledAt  DateTime?     @db.Timestamptz(3)   // also set for NO_SHOW
  cancelReason String?

  createdById  String        @db.Uuid   // who registered the arrival
  calledById   String?       @db.Uuid
  startedById  String?       @db.Uuid   // who pressed "Iniciar atención"
  updatedById  String?       @db.Uuid
  updatedAt    DateTime      @updatedAt @db.Timestamptz(3)

  visit        Visit?

  @@unique([clinicDayId, patientId])     // one entry per patient per day (re-activated, not duplicated)
  @@unique([clinicDayId, ticketNumber])
  @@index([clinicDayId, status, triage, arrivedAt])
  @@map("queue_entries")
}

// ─────────────────────────────── Visit (hand-off target) ───────────────────────────────

enum VisitStatus {
  DRAFT       // started from the queue; clinical data being filled in
  COMPLETED
}

/// Minimal skeleton. The consultation spec adds vitals, SOAP, exams, treatment, etc.
model Visit {
  id           String        @id @default(uuid(7))
  patientId    String
  patient      Patient       @relation(fields: [patientId], references: [id])
  /// Null for visits backfilled from paper / Google Form.
  queueEntryId String?       @unique
  queueEntry   QueueEntry?   @relation(fields: [queueEntryId], references: [id])
  broughtById  String?
  broughtBy    Person?       @relation("VisitBroughtBy", fields: [broughtById], references: [id])
  reasons      VisitReason[]
  triage       TriageLevel?
  status       VisitStatus   @default(DRAFT)
  /// "Fecha de atención".
  startedAt    DateTime      @default(now()) @db.Timestamptz(3)
  completedAt  DateTime?     @db.Timestamptz(3)

  createdAt    DateTime      @default(now()) @db.Timestamptz(3)
  updatedAt    DateTime      @updatedAt @db.Timestamptz(3)
  deletedAt    DateTime?     @db.Timestamptz(3)
  createdById  String        @db.Uuid
  attendedById String?       @db.Uuid
  updatedById  String?       @db.Uuid

  @@index([patientId, startedAt(sort: Desc)])
  @@map("visits")
}
```

Notes on the excerpt:

- **`uuid(7)`**: time-ordered UUIDs (supported by Prisma 7) give better B-tree locality than v4.
  Optional. Plain `uuid()` is fine too, but pick one before the regenerated init migration.
- **`@db.Timestamptz(3)`** everywhere. The app runs in UTC on Vercel and the clinic is UTC-6, so
  storing zone-aware instants removes a class of off-by-6-hours bugs. `ClinicDay.date` and
  `birthDate` are `@db.Date` because they're calendar dates, not instants.
- **Why `reasons` is an enum array and not a join table**: it's a small fixed set, it's never
  queried independently, and Prisma supports `has` / `hasSome` filters on it. The clinic wants
  "fast lane" stats later, and `reasons @> '{VACCINATION}'` covers that.
- **Prefix map** (`DOG→C, CAT→F, BIRD→A, RABBIT→R, RODENT→D, OTHER→X`) goes in
  `src/modules/patients/constants.ts` as an `as const` keyed by the generated `PatientSpecies`
  enum, per typed-constants.md. It is not stored in the DB.

---

## 3. Person: identity rules

- **DUI** handling lives in `src/modules/people/dui.ts`:
  - `normalizeDui(input)`: strip everything that isn't a digit, and require exactly 9 digits.
  - `isValidDui(digits)`: check digit = `(10 - (Σ dᵢ·(9−i) for i=0..7) mod 10) mod 10`, which must
    equal `d₈`. Reject invalid input in Zod with "DUI inválido, revisa el número". At the curb it's
    better to block a typo than to store a wrong "stable identifier".
  - `formatDui(digits)` returns `"01234567-8"` for display.
- **Phone**: `normalizePhone(input)` strips non-digits and drops a leading `503` when 11 digits
  remain. A result of 8 digits starting with 2/6/7 is valid SV; anything else is accepted as
  foreign. One phone is primary. `isWhatsApp` defaults to true because nearly every SV mobile is
  on WhatsApp, and that's the delivery channel the meeting asked for.
- **Minimum to create**: `firstName`, `lastName`. DUI, phone and email are optional in the
  schema. Phone requiredness is a UI rule (see Open questions).
- `nameNorm` and lowercase email are written **only** by `peopleRepository.create/update` through
  one shared `normalizeText()` (`src/lib/text/normalize.ts`):

```ts
export function normalizeText(s: string): string {
  return s
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')   // á→a, ñ→n, ü→u
    .toLowerCase()
    .replace(/[^a-z0-9@.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
```

Writes and queries go through the same function, so accent handling stays consistent. That's why
`unaccent` isn't needed. Its `IMMUTABLE` problem would also force a wrapper function and a raw SQL
expression index that Prisma can't represent, and that index would show up as drift on every
`migrate dev`.

---

## 4. Expediente numbering

**Format** `<prefix>-<YY>-<seq>`: `C-26-0134`. `seq` is zero-padded to at least 4 digits and is
allowed to grow to 5 (it's never truncated).

**Sequence scope: per prefix, per year, resetting each January** (clinic timezone). This matches the
prototype, so the number alone tells staff the species and the year of first registration. It also
keeps numbers short enough to say aloud and write on a card.

**Assigned when the patient is created** (Flow 1 "registrar nuevo", or the backfill importer), not
at the first consultation. Reasons:

1. Expediente and patient are the same thing in the clinic's vocabulary. A patient without a
   number is the exact paper-era problem they asked us to fix.
2. Staff can write the number on the triage card while the person is still in line. The
   consultation room then opens it by number with zero searching, and the meeting said that
   searching is where the wait time goes.
3. Flow 2's "new/empty expediente" hand-off needs an addressable record before any visit exists.
4. The cost is that a registered no-show "consumes" a number. That's harmless: the patient still
   exists and will reuse it next time.

**Generation** happens in the same interactive transaction as the patient insert:

```ts
// patients/repository: inside prisma.$transaction(async (tx) => { … })
const [{ lastValue }] = await tx.$queryRaw<{ lastValue: number }[]>`
  INSERT INTO file_number_counters (prefix, year, "lastValue")
  VALUES (${prefix}, ${yy}, 1)
  ON CONFLICT (prefix, year)
  DO UPDATE SET "lastValue" = file_number_counters."lastValue" + 1
  RETURNING "lastValue"`;
const fileNumber = `${prefix}-${String(yy).padStart(2, '0')}-${String(lastValue).padStart(4, '0')}`;
await tx.patient.create({ data: { fileNumber, /* … */ } });
```

- The `ON CONFLICT DO UPDATE` takes a row lock on `(prefix, year)`. Two concurrent registrations
  of dogs serialize on that row for a few milliseconds, and nothing else is blocked.
- **Gapless**: if the patient insert fails, the transaction rolls back the increment, which
  wouldn't happen with a Postgres `SEQUENCE`.
- `Patient.fileNumber @unique` is the backstop.
- `yy` comes from `clinicToday()` (see §5). For backfilled patients it's the year of their first
  recorded visit, so 2026 paper patients get `-26-` numbers in the same sequence.
- **Species correction after assignment** doesn't renumber, so a cat once mistyped as a dog keeps
  `C-…`. Renumbering would break every card, PDF and WhatsApp message already sent. The UI shows
  the real species next to the number. (Open question #3 covers whether they'd rather renumber.)

---

## 5. Queue model and state machine

### ClinicDay

- `clinicToday()` in `src/lib/time/clinic-day.ts` returns the date in `America/El_Salvador` using
  `Intl.DateTimeFormat`. Never use `new Date()` date parts on the server, which runs in UTC.
- **Created lazily** with
  `upsert({ where: { date }, create: { date }, update: {} })` on the first enqueue of the day.
  There's no admin "open day" step, and nothing is hardcoded to Monday/Thursday (they may open
  extra days).
- **Close**: a manual "Cerrar jornada" action, plus a lazy sweep when the next ClinicDay is
  created. Both move leftover `WAITING`/`CALLED` entries to `NO_SHOW` and set `closedAt`. Entries
  left in `IN_CONSULTATION` stay as they are, since their Visit drafts are real work.

### Enqueue (end of Flow 1), one transaction

1. Upsert the ClinicDay.
2. If a `QueueEntry(clinicDayId, patientId)` exists:
   - If it's `CANCELLED` or `NO_SHOW`, **re-activate** it (back to `WAITING`, keeping `arrivedAt`
     and ticket number, which is fair because they were already in line).
   - If it's active or `DONE`, return 409 "Ya está en la cola de hoy" with the entry.
3. Get a ticket with
   `UPDATE clinic_days SET "lastTicketNumber" = "lastTicketNumber" + 1 WHERE id = $1 RETURNING "lastTicketNumber"`.
4. Insert the QueueEntry with `triage`, `reasons`, `broughtById`, `createdById = currentUser.id`.
5. If `broughtById` isn't linked to the patient yet, insert `PatientPerson(role: RESPONSIBLE)`.
   This is what makes "the record may be under whoever brought it first" searchable from then on.

Triage defaults to the suggestion from the motivos: `EMERGENCY` → `RED`, otherwise `GREEN`. The
service applies it if the client omits triage, and the UI preselects the same value.

### Transitions (in `src/modules/queue/constants.ts`)

```ts
export const QUEUE_TRANSITIONS = {
  WAITING:         ['CALLED', 'IN_CONSULTATION', 'NO_SHOW', 'CANCELLED'],
  CALLED:          ['WAITING', 'IN_CONSULTATION', 'NO_SHOW', 'CANCELLED'], // WAITING = "no respondió, regresar a la cola"
  IN_CONSULTATION: ['DONE'],
  DONE:            [],
  NO_SHOW:         ['WAITING'],   // showed up late, same day
  CANCELLED:       ['WAITING'],
} as const satisfies Record<QueueStatus, readonly QueueStatus[]>;
```

(Keys and values typed against the generated `QueueStatus` enum, not bare strings.)

**Concurrency**: two students may tap "Iniciar atención" on the same row. Every transition is a
conditional update:

```ts
const { count } = await tx.queueEntry.updateMany({
  where: { id, status: { in: allowedFrom } },
  data: { status: 'IN_CONSULTATION', startedAt: now, startedById: user.id },
});
if (count === 0) throw new QueueTransitionConflictError(); // 409 "Otra persona ya inició esta atención"
```

No version column is needed.

### Ordering ("who's next")

```ts
prisma.queueEntry.findMany({
  where: { clinicDayId, status: { in: ['WAITING', 'CALLED'] } },
  orderBy: [{ triage: 'asc' }, { arrivedAt: 'asc' }],   // enum order = RED, YELLOW, GREEN
  include: { patient: { select: { id, fileNumber, name, species, allergies } }, broughtBy: { select: { firstName, lastName } } },
});
```

Position is **derived** (row index), so a triage change re-sorts the queue instantly with no
renumbering writes. `ticketNumber` is the stable human handle; position is not. The "fast lane"
the meeting asked for (vaccination/deworming shouldn't wait behind consultations) is a **view
filter**: `reasons ⊆ {VACCINATION, DEWORMING}`. It needs no schema.

### Hand-off to the expediente (Flow 2)

"Iniciar atención", one transaction:

1. Conditional transition `WAITING|CALLED → IN_CONSULTATION`.
2. `visit.create({ patientId, queueEntryId, broughtById, reasons, triage, createdById, attendedById: user.id })`.
3. Return `{ visitId, patientId, isFirstVisit }`, where
   `isFirstVisit = count(visits where patientId, deletedAt null) === 1`.

The client then navigates to the expediente (`ROUTES.patientDetail(patientId)`) with that Visit
open as the active draft. For a first visit the expediente simply has no history. There's no
separate "empty expediente" entity, because the number and the patient record already exist from
registration. `DONE` is set when the consultation spec completes the Visit, or via a manual
"Finalizar" action.

---

## 6. Duplicate prevention

**Persons**

| Signal | Strength | Behaviour |
|---|---|---|
| Same DUI | Hard (DB unique) | Never create. The service returns the existing person, restoring it if soft-deleted. |
| Same phone digits (any `PersonPhone`) | Strong | 409 `POSSIBLE_DUPLICATE` with candidates. The UI shows "¿Es alguna de estas personas?" and the user picks one or confirms with `confirmNotDuplicate: true`. |
| `similarity(nameNorm, $new) ≥ 0.6` **and** no DUI on either | Weak | Shown as suggestions in the same response. Never blocks on its own. |

**Patients**: there's no DB uniqueness, because names collide legitimately ("Chelita"). On create,
if any linked/selected person already has a patient with `similarity(nameNorm) ≥ 0.7` and the same
species, the response is 409 with "<Nombre> (C-26-0012) ya está registrado con esta persona". The
user confirms or picks it. The search-first UX ("Busca primero…") is the main defense, and this is
the safety net.

**Primary contact uniqueness**: Prisma can't declare a partial unique index (`WHERE
"isPrimaryContact"`), and a hand-written one in a migration gets dropped as drift on the next
`migrate dev`. The service enforces it instead: setting a primary contact runs
`updateMany({ where: { patientId }, data: { isPrimaryContact: false } })` and then sets the new one
in the same transaction. The first link created for a patient is always primary.

Merging duplicates (two Person rows for the same human) is out of scope. The model supports it
later by re-pointing `PatientPerson`, `QueueEntry.broughtById` and `Visit.broughtById`, then
soft-deleting the loser.

---

## 7. Search (Flow 1)

### Endpoint

`GET /api/arrivals/search?q=…` returns `{ patients: PatientHit[], people: PersonHit[] }`, with at
most 20 patients and 5 people.

- `PatientHit`: `{ id, fileNumber, name, species, sex, breed, people: [{ id, firstName, lastName, role, isPrimaryContact }], lastVisitAt, inQueueToday: { status, ticketNumber } | null, score }`
- `PersonHit` covers people who match but have **no patient** that matched. The UI shows them as
  "Registrar nueva mascota para <persona>". This handles the second pet of a known person.

### Query classification (in the service, before any SQL)

| Input (after trim) | Interpreted as | SQL |
|---|---|---|
| `^[CFARDXcfardx]-?\d{2}-?\d{1,5}$` | Expediente | `fileNumber = canonical(q)` (unique index) |
| 9 digits, or `\d{8}-\d` | DUI | `people.dui = digits` (unique index), then their patients |
| exactly 8 digits / `+503…` | Phone (full) | `person_phones.digits = $d` |
| 3-7 digits | Phone (partial) | `digits LIKE '%' || $d || '%'` (trigram GIN serves `LIKE`) |
| contains `@` | Email | `email LIKE $q || '%'` (trigram GIN) |
| anything else, ≥ 2 chars | Text | Ranked name search below |
| < 2 chars | — | No request (client) |

A structured hit returns immediately with score 1.0. If an 8- or 9-digit query gets no match,
fall back to the other digit interpretation before returning empty.

### Ranked text search

`q` is `normalizeText(input)`, split into tokens (keep at most 4, drop tokens shorter than 2
characters). The query runs in a short interactive transaction so `SET LOCAL` works through Neon's
transaction-mode pooler:

```sql
SET LOCAL pg_trgm.word_similarity_threshold = 0.45;

WITH tokens(t) AS (SELECT unnest($tokens::text[])),
-- 1. Candidate generation: index-driven. Prisma.sql builds one `$tᵢ <% col` per token, OR-ed.
pat_c AS (
  SELECT id FROM patients
  WHERE "deletedAt" IS NULL AND ($t1 <% "nameNorm" OR $t2 <% "nameNorm" /* … */)
),
per_c AS (
  SELECT id FROM people
  WHERE "deletedAt" IS NULL AND ($t1 <% "nameNorm" OR $t2 <% "nameNorm" /* … */)
),
cand AS (
  SELECT id AS patient_id FROM pat_c
  UNION
  SELECT pp."patientId" FROM per_c JOIN patient_people pp ON pp."personId" = per_c.id
),
-- 2. Scoring on the (small) candidate set: each token takes its best match in the pet's name
--    or any linked person's name.
scored AS (
  SELECT c.patient_id,
         avg(best.s)                                   AS token_score,
         bool_or(best.src = 'pet')                     AS hit_pet,
         bool_or(best.src = 'person')                  AS hit_person,
         bool_or(pt."nameNorm" LIKE tok.t || '%')      AS pet_prefix
  FROM cand c
  JOIN patients pt ON pt.id = c.patient_id AND pt."deletedAt" IS NULL
  CROSS JOIN tokens tok
  CROSS JOIN LATERAL (
    SELECT s, src FROM (
      SELECT word_similarity(tok.t, pt."nameNorm") AS s, 'pet' AS src
      UNION ALL
      SELECT word_similarity(tok.t, pe."nameNorm"), 'person'
      FROM patient_people pp JOIN people pe ON pe.id = pp."personId" AND pe."deletedAt" IS NULL
      WHERE pp."patientId" = pt.id
    ) x ORDER BY s DESC LIMIT 1
  ) best
  GROUP BY c.patient_id
)
SELECT s.patient_id,
       s.token_score
         + CASE WHEN s.hit_pet AND s.hit_person THEN 0.25 ELSE 0 END   -- "Chelita Martínez": pet + responsable
         + CASE WHEN s.pet_prefix THEN 0.10 ELSE 0 END                  -- as-you-type prefix on pet name
         + CASE WHEN lv.last_visit > now() - interval '12 months' THEN 0.05 ELSE 0 END
         AS score,
       lv.last_visit
FROM scored s
LEFT JOIN LATERAL (
  SELECT max(v."startedAt") AS last_visit FROM visits v
  WHERE v."patientId" = s.patient_id AND v."deletedAt" IS NULL
) lv ON true
ORDER BY score DESC, lv.last_visit DESC NULLS LAST
LIMIT 20;
```

A second short query hydrates the hits (people, `inQueueToday` for today's `clinicDayId`) through
regular Prisma `findMany({ where: { id: { in } } })`. That keeps the raw SQL limited to ranking.

Why this shape:

- **`word_similarity` with `<%`** (not `similarity` / `%`) scores a short typed fragment against
  the best-matching *word extent* of the column. So `"martines"` hits `"maria jose martinez lopez"`
  (s/z typo), and `"chel"` hits `"chelita"` while the user is still typing. Both are served by the
  GIN `gin_trgm_ops` indexes declared in the schema.
- **Per-token best match plus the combo bonus** solves the "many Chelitas" problem the clinic asked
  about: `chelita martinez` ranks the Chelita whose responsable is a Martínez above every other
  Chelita, without a denormalized per-patient search document to keep in sync.
- The 0.45 threshold is tuned for 3-8 character fragments. Make it a constant and tune it against
  the real names from the Google Form backfill.
- Later improvement if b/v, s/z/c, ll/y or silent-h misses show up in practice: add a
  `nameNormPhonetic` column (Spanish phonetic folding in TS) with its own trigram index. Don't
  build it until real misses show up.

### Indexes summary

| Index | Type | Serves |
|---|---|---|
| `patients.nameNorm` | GIN trgm | pet name search |
| `people.nameNorm` | GIN trgm | responsable name search |
| `person_phones.digits` | GIN trgm | full and partial phone |
| `people.email` | GIN trgm | email prefix |
| `people.dui` | unique B-tree | DUI exact and the uniqueness rule |
| `patients.fileNumber` | unique B-tree | expediente lookup |
| `patient_people(personId)` | B-tree | person → pets |
| `visits(patientId, startedAt desc)` | B-tree | last visit for ranking and history |
| `queue_entries(clinicDayId, status, triage, arrivedAt)` | B-tree | queue screen |

---

## 8. Auth assumptions (minimal interface)

```ts
// provided by the auth workstream
interface CurrentUser { id: string /* uuid */; role: UserRole }
getCurrentUser(): Promise<CurrentUser>   // throws/redirects if unauthenticated
```

These flows don't make any role checks. Every authenticated user can register arrivals and
operate the queue. Only `id` gets written (`createdById`, `calledById`, `startedById`, …).

The audit columns are `String @db.Uuid` **without a relation** in this schema, because the `User`
model doesn't exist on this branch. When auth merges, a small follow-up migration adds
`@relation(fields: [createdById], references: [id])` (FK, `onDelete: Restrict`) to each. If auth
lands first, write the relations directly. Either way the column names don't change.

**Backfill and system writes** (the Google Form importer) use a seeded "Sistema / Importación"
user id, so `createdById` can stay non-null.

---

## 9. Existing models, modules and the init migration

**Delete**:

- `Owner`, which becomes `Person`.
- `Appointment` + `AppointmentStatus`. The clinic is walk-in only, and the queue replaces the
  concept. If scheduled follow-ups are needed later, they get their own `FollowUp` model tied to
  `Visit`.
- `MedicalRecord`, replaced by `Visit` (skeleton now, clinical fields later). `attachments String[]`
  goes away too, since uploads will be a proper `VisitAttachment` table with S3 keys.

**Module moves** (`src/modules/…`):

- `owners/` becomes `people/` (schema/repository/service plus `dui.ts`, `phone.ts`). The route
  `api/owners` becomes `api/people`.
- `patients/` is updated: `ownerId` gives way to the `people[]` link; add `fileNumber` generation
  and `constants.ts` (species prefix map).
- New: `queue/` (ClinicDay and QueueEntry, transitions), `arrivals/` (search plus the
  "register new + enqueue" orchestration across people/patients/queue), and `visits/` (skeleton).
  `appointments/` and `medical-records/` go away.
- `src/lib/text/normalize.ts`, `src/lib/time/clinic-day.ts`.

**Init migration: regenerate it**, since there's no production data:

```bash
rm -rf prisma/migrations/20260720182624_init
npx prisma migrate dev --name init --create-only
# then hand-edit the generated migration.sql: first line
#   CREATE EXTENSION IF NOT EXISTS pg_trgm;
npx prisma migrate reset   # every dev DB, including teammates'
```

- `pg_trgm` is created in SQL rather than through Prisma's `extensions = […]` datasource field,
  which still sits behind a preview flag and adds nothing here. Neon supports `pg_trgm` natively.
- **Caveat: coordinate with the auth workstream first.** If they've already generated a migration
  on top of `20260720182624_init` (users/sessions), rewriting init breaks their history. In that
  case keep init and add `20260…_arrival_queue` (drop owners/appointments/medical_records, create
  the new tables, and `CREATE EXTENSION` at the top). Either path ends in the same schema.

---

## Open questions

1. **Owner vs. responsable: one entity with a role, or two?** *Default:* one `Person` entity, with
   `PatientPerson.role ∈ {OWNER, RESPONSIBLE}`, and the bringer auto-linked as RESPONSIBLE. *Why:*
   the Google Form already uses both words for the same field. A person is often the owner of one
   pet and the bringer of another, and two tables would duplicate search and deduplication. The
   role still lets surgery/eutanasia consent require an OWNER.
2. **Is a phone required to register a responsable?** *Default:* required in the UI, with an
   explicit "No tiene teléfono" escape. Nullable in the DB. *Why:* WhatsApp is the main delivery
   channel and phone is the second-best identifier after DUI. Elderly responsables without phones
   exist, so it can't be a hard constraint.
3. **Expediente prefix when species is corrected later.** *Default:* the number never changes.
   *Why:* the number gets written on cards and PDFs and sent over WhatsApp, and a stable identifier
   is worth more than a prefix that's always right. The alternative is to renumber and keep the
   old one in `legacyFileNumber`.
4. **Prefix letters for Conejo and Roedor.** The prototype lists C/F/A/R/D/X without saying which
   is which. *Default:* Conejo = R, Roedor = D. *Why:* that's the prototype's order. Confirm before
   the first number is issued, because prefixes are permanent.
5. **Per-species/per-year numbering vs. one global sequence.** *Default:* per species and year, as
   in the prototype. *Why:* it's the clinic-facing format already shown to them, and it's short to
   say aloud. A global `00001` would be simpler but loses that.
6. **Is a DUI check-digit failure a hard error?** *Default:* yes. *Why:* DUI is the stable
   identifier the clinic asked for, and storing a typo silently creates duplicates later.
   Foreigners (passport/carnet de residente) would need a separate `documentType` field, which is
   out of scope for v1. Ask whether that's common.
7. **Can a patient enter the queue twice on the same day** (e.g. vaccine done, then an emergency)?
   *Default:* no. One entry per patient per day. A cancelled or no-show entry is re-activated, and
   a DONE one needs a manual new consultation from the expediente. *Why:* it keeps
   `@@unique([clinicDayId, patientId])` as a hard guarantee against the double-registration
   problem when several students are walking the line.
8. **Should the queue support manual reordering beyond triage?** *Default:* no. Order is triage,
   then arrival, and changing the triage is the only override. *Why:* a derived order can't drift
   and needs no "position" writes from several phones at once. Ask whether docentes routinely
   pull a specific patient forward.
9. **Is the vaccination/deworming "fast lane" a separate queue, or a filter on the same one?**
   *Default:* a filter/tab on the same queue, derived from `reasons`. *Why:* the meeting described
   it as a routing hint (colour cards), not a separate staff line. If they really run two lines
   with two ticket counters, add `lane` to QueueEntry and the counter.
10. **When does a queue entry become DONE?** *Default:* automatically when its Visit is completed
    by the consultation flow, plus a manual "Finalizar". *Why:* students forget to finish records
    (meeting), so the queue can't depend on that alone.
11. **What happens to leftovers at day close?** *Default:* WAITING/CALLED become NO_SHOW;
    IN_CONSULTATION stays open. *Why:* no-show counts are useful stats, and in-progress Visits
    hold real clinical work.
12. **Backfill year for expedientes** of patients imported from the Google Form or paper.
    *Default:* the year of their first recorded visit, numbered in the same sequence, with the old
    handwritten number kept in `legacyFileNumber`. *Why:* it gives one numbering scheme for
    everything, and staff can still find a paper file by its old number.
13. **Auth `User.id` type and merge order.** *Default:* UUID; the audit columns land without FKs
    and a follow-up migration adds them. *Why:* it unblocks this work without waiting on auth.
    It needs a quick confirmation that auth uses UUID ids and whether their migration already sits
    on top of the current init (that decides regenerate vs. add a migration, §9).
