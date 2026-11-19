# Arrival & Queue (Flow 1 + Flow 2) — implementation architecture

Author role: software architect. Scope: Flow 1 (Registrar llegada) and Flow 2 (Cola) only.
Read before writing this: README, tech-stack.md, all `agent-os/standards/**`, `prisma/schema.prisma`,
`src/**`, `package.json`, `next.config.ts`, the discovery notes, and the Next 16 docs bundled in
`node_modules/next/dist/docs` (Route Handlers aren't cached by default; Server Actions are
dispatched one at a time per client; Middleware is now `proxy.ts`).

---

## 0. Decisions in one screen

| Topic | Decision |
|---|---|
| Module boundaries | Rename `owners` to **`guardians`** (= *responsable*). Add **`visits`**, which owns the queue/Visit table and its state machine. Add **`intake`**, an orchestration module with **no tables of its own**: search plus the register-arrival use cases. Leave `appointments` alone; it's a different concept (scheduled), see §9. |
| Transport | **Route Handlers only** for these flows, called from TanStack Query. **No Server Actions**: they're dispatched one at a time per client, they don't support abort/polling, and the stack doc already names Route Handlers as the API layer. RSC is used for page shells, the auth gate and **prefetching the queue into a `HydrationBoundary`**, so the first paint on a slow connection isn't empty. |
| Search | `POST /api/intake/search` (POST so that DUI, phone and names **never appear in URLs**, Vercel logs or Sentry transaction names). Debounce 250 ms, min 2 chars, abort the previous request through TanStack's `signal`, 15 results max, grouped by patient. Classify the query server-side as DUI, phone, email or text. Text search uses app-maintained normalized columns plus a `pg_trgm` GIN index. |
| Real-time | **Polling**: `refetchInterval: 5000` while the tab is visible, plus refetch on focus/reconnect and an immediate invalidate after every mutation. No websockets (Vercel functions can't hold them). No SSE (one long-lived function per phone, and Neon's pooled endpoint doesn't support `LISTEN/NOTIFY`). |
| Concurrency | Every state transition is a **compare-and-swap** (`UPDATE … WHERE id = ? AND status = 'WAITING'`). "Atender siguiente" uses `FOR UPDATE SKIP LOCKED`, so two simultaneous "next" calls get **different** patients. When the swap loses, the response is a 409 with who won. Edits use an integer `version` column. |
| Optimism | Optimistic **only** for start/claim (move the row out of *En espera* and roll back on 409). Enqueue and registration are **not** optimistic: we need the server's position and expediente number. Both are made **idempotent** with a client-generated `clientRequestId`. |
| Flaky network | TanStack `networkMode: 'online'` pauses mutations offline and resumes them on reconnect. `clientRequestId` makes resends safe. Offline banner. The new-patient form draft goes to `sessionStorage`. No PWA or IndexedDB outbox in v1. |
| Auth seam | `src/lib/auth/current-user.ts` exposes `getCurrentUser()` / `requireUser()`. `src/lib/auth/permissions.ts` exposes `can(user, PERMISSION.X)`. The flows check **permissions, not roles**; the auth developer owns the role→permission map. A dev stub sits behind an env flag and throws in production. |
| UI copy | Spanish strings in typed `as const` catalogs under `src/i18n/es/*.ts`. Enum labels are `satisfies Record<Enum, string>` so they're exhaustive. Error **codes** cross the wire; the client maps code → Spanish. No i18n library (one locale), but the layout is drop-in compatible with `next-intl`. |
| "Today" | The clinic's day is computed in **`America/El_Salvador`** (UTC−6, no DST) by an injectable `clock`. Vercel runs in UTC, and 18:00 local is already "tomorrow" in UTC. |
| Responsive | Mobile-first SCSS: `min-width` breakpoint tokens and mixins, and one component tree adapted with CSS only (no UA sniffing, no render-time `matchMedia`). The AppShell `<nav>` is a bottom bar on phones and a sidebar on desktop. Performance budget: ≤ 170 KB JS, LCP ≤ 2.5 s on Slow 4G, enforced by Lighthouse CI. See §12. |
| Tests | Vitest for unit tests (pure functions, services with fake repos) and integration tests (real Postgres, including race tests). Playwright e2e on Pixel 7, iPhone 13 and desktop viewports, with **two browser contexts** to prove multi-phone sync and conflict handling. |

---

## 1. Data the flows need (architectural requirements, not a full data model)

The details belong to whoever owns the schema. These are the properties the architecture depends on.

```prisma
enum PatientSpecies { DOG CAT BIRD RABBIT RODENT OTHER }   // add RODENT (prototype: Roedor)
enum PatientSex     { MALE FEMALE UNKNOWN }                 // replaces free-text `sex`
enum TriageLevel    { GREEN YELLOW RED }
enum VisitReason    { CONSULTATION EMERGENCY PRE_SURGICAL VACCINATION DEWORMING FOLLOW_UP SURGERY EUTHANASIA }
enum VisitStatus    { WAITING IN_ATTENTION DONE CANCELLED }
enum VisitCancelReason { NO_SHOW LEFT DUPLICATE OTHER }

model Guardian {                       // table "guardians" — was Owner
  id, firstName, lastName,
  firstNameNormalized, lastNameNormalized   // lowercase, accent-stripped; maintained in service
  dui String? @unique                  // stored as 9 digits, no dash; formatted on output
  phone String?                        // digits only (SV: 8 digits)
  email String?                        // NOT unique, NOT required
  createdAt, updatedAt, deletedAt
}

model Patient {
  id, name, nameNormalized, species, sex, recordNumber String @unique,   // "C-26-0134"
  ...existing optional fields...
  guardians PatientGuardian[]
}

model PatientGuardian {                // many-to-many: owner and/or whoever brings it
  patientId, guardianId, isPrimary Boolean, createdAt
  @@id([patientId, guardianId])
}

model Visit {                          // one row = one queue entry on one clinic day
  id
  patientId
  broughtByGuardianId                  // who is physically in line today
  serviceDate   DateTime @db.Date      // clinic-local date
  arrivedAt     DateTime @default(now())
  reasons       VisitReason[]
  triage        TriageLevel
  note          String?
  status        VisitStatus @default(WAITING)
  startedAt DateTime?, startedById String?, finishedAt DateTime?
  cancelledAt DateTime?, cancelReason VisitCancelReason?
  registeredById String               // no FK until the users table exists; add FK in auth's PR
  clientRequestId String @unique       // idempotency key from the phone
  version Int @default(0)              // optimistic concurrency for edits
  @@index([serviceDate, status])
}

model RecordNumberCounter { prefix String, year Int, lastValue Int, @@id([prefix, year]) }
```

Raw SQL in the migration (Prisma can't express these):

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;                              -- available on Neon
CREATE INDEX patients_name_trgm  ON patients  USING gin ("nameNormalized" gin_trgm_ops);
CREATE INDEX guardians_first_trgm ON guardians USING gin ("firstNameNormalized" gin_trgm_ops);
CREATE INDEX guardians_last_trgm  ON guardians USING gin ("lastNameNormalized"  gin_trgm_ops);
CREATE INDEX guardians_phone ON guardians (phone);
-- one active queue entry per patient per day:
CREATE UNIQUE INDEX visits_one_active_per_day ON visits ("patientId", "serviceDate")
  WHERE status IN ('WAITING','IN_ATTENTION');
```

Why normalized columns rather than the `unaccent` extension: `unaccent()` isn't `IMMUTABLE`, so indexing it
requires a wrapper function. Normalizing in TypeScript (`s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()`)
is simpler, testable, and portable.

**Expediente number** is assigned **at registration**, inside the same transaction:
`INSERT INTO record_number_counters … ON CONFLICT (prefix, year) DO UPDATE SET "lastValue" = "lastValue" + 1 RETURNING "lastValue"`.
The row lock serializes concurrent registrations of the same species, and a rollback leaves no gap. The format
lives in a pure `formatRecordNumber(prefix, yy, seq)`. The number is immutable even if species is corrected later.

The **"new/empty expediente" in Flow 2** is therefore not a special object. A first-visit patient already has a
`recordNumber` and simply has no completed visits. The hand-off target is the same expediente route either way,
and that page renders an empty state.

---

## 2. Module boundaries

```
src/modules/
  guardians/            (renamed from owners)
    constants.ts        DUI_LENGTH, normalizers re-export
    schema/guardian.schema.ts      createGuardianSchema, guardianDtoSchema
    repository/guardian.repository.ts
    service/guardian.service.ts    create, findByDui, linkToPatient
  patients/
    constants.ts        SPECIES_RECORD_PREFIX satisfies Record<PatientSpecies, string>
    schema/patient.schema.ts
    repository/patient.repository.ts
    repository/record-number.repository.ts
    service/patient.service.ts     createWithRecordNumber(tx, …)
  visits/
    constants.ts        TRIAGE_RANK satisfies Record<TriageLevel, number>; ACTIVE_STATUSES; QUEUE_POLL_MS
    schema/visit.schema.ts          enqueue/update/cancel inputs; queueEntryDtoSchema; queueSnapshotDtoSchema
    repository/visit.repository.ts  incl. raw SQL claimNext (FOR UPDATE SKIP LOCKED)
    service/queue.service.ts        getSnapshot, enqueue(tx), start, startNext, release, update, cancel
    domain/queue-order.ts           pure comparator + position calc
    domain/triage.ts                suggestTriage(reasons) → RED if EMERGENCY
  intake/                (no tables)
    schema/intake.schema.ts         searchInput, searchResultDto, registerArrivalInput, registerNewInput
    domain/classify-query.ts        pure: 'dui' | 'phone' | 'email' | 'text' + normalized value
    repository/search.repository.ts raw SQL search across patients ⨝ patient_guardians ⨝ guardians
    service/intake.service.ts       search, registerArrival, registerNewPatient (one prisma.$transaction)
```

Rules:

- `schema/**`, `constants.ts` and `domain/**` are **isomorphic**: no Prisma client and no `server-only`, so client
  forms import the same Zod schemas.
- `repository/**` and `service/**` start with `import 'server-only'` (this needs the `server-only` package, which isn't installed yet).
- Cross-module calls go **service → service**, never into another module's repository. `intake.service` is the
  only place that opens a transaction spanning guardians, patients and visits. It passes `tx` to
  `patientService.createWithRecordNumber(tx, …)` and `queueService.enqueue(tx, …)`; those methods accept an
  optional `tx: Prisma.TransactionClient`.
- Services return **DTOs** (mapped explicitly), never raw Prisma rows (standard 3.4). The DTO schemas in
  `schema/` are the response contract and are reused by the client to parse responses.
- Domain errors: `src/lib/errors/domain-error.ts` holds `class DomainError { code: ErrorCode; httpStatus; details? }`.
  Each module throws subclasses (`VisitAlreadyStartedError`, …). `ERROR_CODE` is a typed const in
  `src/lib/errors/codes.ts`.

**Rename owners→guardians now.** There's no UI and no data yet. Leaving it means every later PR translates
between "owner" and "responsable". Keep "owner" only as a *relationship* concept (`isPrimary`) if the clinic
later distinguishes legal owner from companion.

---

## 3. API surface

All routes go through one wrapper, `src/lib/http/route.ts`:

```ts
export const route = <TBody, TOut>(opts: {
  permission: Permission
  body?: z.ZodType<TBody>
  handler: (ctx: { user: CurrentUser; body: TBody; params: …; request: NextRequest }) => Promise<TOut>
  status?: number
}) => async (request, context) => { … }
```

The wrapper: `requireUser()` → permission check → same-origin `Origin` check on non-GET → Zod parse → handler →
JSON. It maps `ZodError` → 400 and `DomainError` → its status. Anything else **is re-thrown** (Sentry's
`onRequestError` reports it; per the Sentry standard there's no logging try/catch). It also sets
`Cache-Control: no-store` by default.

**Error shape (every 4xx):**

```ts
type ApiError = {
  error: {
    code: ErrorCode            // 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND'
                               // | 'ALREADY_IN_QUEUE' | 'VISIT_ALREADY_STARTED' | 'VISIT_NOT_WAITING'
                               // | 'QUEUE_EMPTY' | 'VERSION_CONFLICT' | 'GUARDIAN_DUI_EXISTS'
    message: string            // English, developer-facing; never shown to users
    fields?: Record<string, string[]>   // VALIDATION_FAILED only (z.flattenError)
    details?: Record<string, unknown>   // e.g. { visitId, startedBy: { displayName } }
  }
}
```

This replaces the current inconsistent `{ error: issues }` / `{ error: message }`, and the existing owners and
patients handlers migrate to it during the rename.

### Endpoints

| Method / path | Permission | Body → Response |
|---|---|---|
| `POST /api/intake/search` | `intake:register` | `{ q: string(2..80), limit?: 1..15 }` → `{ kind: 'dui'\|'phone'\|'email'\|'text', results: PatientMatch[] }` |
| `POST /api/intake/arrivals` | `intake:register` | `{ clientRequestId: uuid, patientId: uuid, broughtByGuardianId?: uuid, reasons: VisitReason[1..], triage, note?: ≤280 }` → **201** `{ entry: QueueEntryDto, position: number }`; **200** with the same body on an idempotent replay; **409** `ALREADY_IN_QUEUE` `{ details: { visitId, position } }` |
| `POST /api/intake/registrations` | `intake:register` | `{ clientRequestId, guardian: { id } \| { firstName, lastName, phone?, dui?, email? }, patient: { name, species, sex }, reasons, triage, note? }` → **201** `{ patient: { id, name, recordNumber }, entry, position }`; **409** `GUARDIAN_DUI_EXISTS` `{ details: { guardianId, displayName } }` |
| `GET /api/queue` | `queue:view` | → `QueueSnapshotDto` with `ETag` + `Cache-Control: private, no-cache` |
| `POST /api/queue/visits/:id/start` | `queue:attend` | `{}` → `{ entry, handoffHref }`; **409** `VISIT_ALREADY_STARTED` `{ details: { startedBy } }` |
| `POST /api/queue/next` | `queue:attend` | `{}` → `{ entry, handoffHref }`; **404** `QUEUE_EMPTY` |
| `POST /api/queue/visits/:id/release` | `queue:attend` | `{}` → back to WAITING, keeps the original `arrivedAt` (for an accidental "Iniciar"); only the starter or `queue:manage` |
| `PATCH /api/queue/visits/:id` | `queue:manage` | `{ version, triage?, reasons?, note? }` → `{ entry }`; **409** `VERSION_CONFLICT` with the current entry |
| `POST /api/queue/visits/:id/cancel` | `queue:manage` | `{ reason: VisitCancelReason }` → `{ entry }` |

```ts
type PatientMatch = {
  patientId; name; species; sex; recordNumber
  guardians: { id; displayName; duiMasked /* '••••4567-8' */; phoneMasked; isPrimary }[]   // ≤3
  lastVisitDate: string | null          // ISO date, for disambiguating "Canela" #1 vs #2
  activeVisitToday: { visitId; status } | null   // UI shows "Ya está en la cola", blocks re-adding
  matchedOn: ('patientName'|'guardianName'|'dui'|'phone'|'email')[]
}

type QueueEntryDto = {
  visitId; version; status; triage; reasons; note
  arrivedAt; startedAt; startedBy: { id; displayName } | null
  patient: { id; name; species; recordNumber; isFirstVisit }
  broughtBy: { id; displayName }
}

type QueueSnapshotDto = {
  serviceDate: string                   // 'YYYY-MM-DD' clinic-local
  serverTime: string                    // for client clock-skew correction of wait times
  waiting: QueueEntryDto[]              // already sorted: TRIAGE_RANK desc, arrivedAt asc
  inAttention: QueueEntryDto[]
  doneCount: number
}
```

Returning `handoffHref` (built with `ROUTES.patientRecord(patientId, { visitId })`) keeps routing knowledge on
the server. The page that receives it is out of scope; a placeholder will do.

---

## 4. Search behavior

**Client (`useIntakeSearch`)**

- Debounce the input value **250 ms** with `useDeferredValue` plus a small `useDebouncedValue` hook. The query
  key is `['intake','search', debouncedQ]`.
- `enabled: debouncedQ.trim().length >= 2` (or ≥ 4 digits when the input is numeric, so a DUI or phone prefix
  isn't searched on "70").
- `queryFn: ({ signal }) => api.post('/api/intake/search', { q }, { signal })`. TanStack aborts the stale
  request when the key changes, so out-of-order responses can't overwrite newer ones.
- `placeholderData: keepPreviousData` keeps the old results visible while the next ones load (no flicker
  outdoors). `staleTime: 30_000` and `gcTime: 5 min` make backspacing instant. `retry: 1`.
- Below 2 chars, show the hint *"Busca primero — así evitamos duplicar un paciente que ya existe."*.
- The **"Registrar nuevo"** action is always visible at the bottom of the results, not only on zero results:
  duplicate names make "no match" unreliable. The typed text pre-fills the form (as the pet name if the query
  was text, as the DUI or phone if it was digits).
- Input attributes: `type="search" inputMode` (switch to `numeric` with a toggle chip "DUI/Tel."),
  `enterKeyHint="search"`, `autoComplete="off"`, font-size ≥ 16px (otherwise iOS zooms in).
- Focus animation: a CSS transform/transition driven by a BEM modifier `.intake-search--active` (focused or
  non-empty), wrapped in `@media (prefers-reduced-motion: no-preference)`. Use no JS animation library and no
  View Transitions; a plain transition is enough for one element.

**Server (`intake.service.search`)**

- `classifyQuery(q)`. Strip spaces and dashes, then:
  - 9 digits (or `########-#`) → **dui**, exact match.
  - 8 digits starting with 2/6/7 → **phone**, exact match.
  - 4–8 digits → digit **prefix** over phone and DUI.
  - Contains `@` → **email** (case-insensitive prefix).
  - Otherwise → **text**.
- Text: normalize, split into tokens, and require **every** token to match (`ILIKE '%tok%'`, served by the trigram
  index) at least one of patient name, guardian first name or guardian last name. "canela lopez" then narrows to
  López's Canela. Rank by `greatest(similarity(...))` desc, then `lastVisitDate` desc nulls last.
- One raw SQL query (`prisma.$queryRaw` with a tagged template; no string concat) returns patient ids with a
  rank. A second Prisma query loads the DTO fields for those ≤15 ids. Two cheap queries are easier to keep typed
  than one huge aggregate.
- Soft-deleted rows are excluded. Results are capped at **15**: on a phone the user scrolls one screen, and
  more than that means "type more".
- Never log `q`. Sentry gets only `{ kind, resultCount }`.

---

## 5. Real-time queue across phones

**Polling, done carefully.** That fits Vercel + Neon, and at this scale (≤ ~10 phones, ≤ ~80 entries a
morning, 2 mornings a week) the cost is negligible: 10 phones × 12 req/min × 240 min ≈ 29k tiny requests a day.

```ts
useQuery({
  queryKey: queueKeys.today(),
  queryFn: ({ signal }) => api.get('/api/queue', { signal }, queueSnapshotDtoSchema),
  refetchInterval: QUEUE_POLL_MS,            // 5000
  refetchIntervalInBackground: false,        // hidden tab / locked phone → stop
  refetchOnWindowFocus: true,                // unlock phone → instantly fresh
  refetchOnReconnect: true,
  staleTime: 2_000,
})
```

- After every mutation from this phone (`onSettled`), `invalidateQueries(queueKeys.today())` runs, so the actor
  sees the change immediately and the others see it within ≤ 5 s.
- **ETag** (in a later slice): the handler first runs one aggregate,
  `SELECT count(*), max("updatedAt") FROM visits WHERE "serviceDate" = $1`, and hashes it. If it matches
  `If-None-Match`, it returns `304` without loading the list. The browser HTTP cache handles the conditional
  request transparently under `Cache-Control: private, no-cache`.
- Wait times tick locally once per **30 s** (a single `useNow(30_000)` at the list root, not one timer per row).
  `elapsed = now + (serverTime − clientTimeAtFetch) − arrivedAt` corrects for phones with wrong clocks.
- The intake phone doesn't poll the queue. After an enqueue it shows the returned `position` ("Posición 4 en la
  cola") and links to `/queue`.
- RSC prefetch: `src/app/(clinic)/queue/page.tsx` calls `queueService.getSnapshot()` directly (not over HTTP),
  `prefetchQuery`s it into a per-request `QueryClient`, and renders `<HydrationBoundary>`. It has to serialize
  through the same DTO.

Rejected:
- Websockets: Vercel functions can't hold them.
- SSE: one function invocation per open phone, capped by function duration. The fan-out source would need
  Postgres `LISTEN/NOTIFY`, which Neon's PgBouncer (transaction mode) doesn't support, or a paid pub/sub such as
  Pusher or Ably. Both cost complexity for a ≤ 5 s improvement nobody needs.

Upgrade path: if 5 s ever feels slow, add a hosted pub/sub that sends a "queue changed" ping. Clients then just
call `invalidateQueries`; the polling code stays as the fallback.

---

## 6. Concurrency, optimism, conflicts

| Race | Mechanism | User sees |
|---|---|---|
| Two people tap **"Iniciar atención" on the same row** | `updateMany({ where: { id, status: WAITING }, data: { status: IN_ATTENTION, startedById, startedAt, version: { increment: 1 } } })`. A count of 0 → re-read → `VISIT_ALREADY_STARTED` with `startedBy`. | Loser: the row snaps back into place, then a toast, *"Ana López ya está atendiendo a Canela"*, and the queue refetches. |
| Two people tap **"Atender siguiente"** at once | One transaction: `SELECT id FROM visits WHERE "serviceDate"=$1 AND status='WAITING' ORDER BY <triage rank> DESC, "arrivedAt" ASC LIMIT 1 FOR UPDATE SKIP LOCKED`, then the update. Works through Neon's pooler because it runs inside a transaction. | Each gets a **different** patient. If the queue empties, *"No hay pacientes en espera"*. |
| Same patient registered twice today (two walkers, or a retry) | Partial unique index `visits_one_active_per_day`; catch Prisma `P2002` → `ALREADY_IN_QUEUE` with the position. A replay with the same `clientRequestId` → 200 with the original entry. | *"Canela ya está en la cola (posición 3)"*. Search results also mark it ahead of time. |
| Concurrent registration of same-species patients | Counter-row lock (§1). | Nothing; numbers stay sequential. |
| Triage edited while someone else edits it | `version` CAS → `VERSION_CONFLICT` + current entry. | *"Alguien actualizó esta entrada"*, and the form reloads with fresh values. |
| New guardian with an existing DUI | `GUARDIAN_DUI_EXISTS` (unique index). | *"Ya existe un responsable con ese DUI: María López — ¿usarlo?"* → retry with `guardian: { id }`. |

**Optimistic update (start only):** in `onMutate`, cancel the queue query, snapshot it, move the entry into
`inAttention` with `startedBy = me`, and navigate **only on success** to `handoffHref`. `onError` restores the
snapshot. Navigating optimistically would land the user in a patient record someone else owns.

---

## 7. Offline / flaky connectivity outdoors

v1 is honest about being "online-first with graceful pauses". It is not offline-first.

- The global `QueryClient` (in `providers.tsx`) is currently created with no defaults. Configure it:
  - queries: `retry: (n, err) => isNetworkError(err) && n < 3`, never retrying 4xx.
  - mutations: `networkMode: 'online'`, `retry: 3` on network errors only, exponential backoff.
- A paused mutation (offline) **resumes automatically on reconnect**. That's safe because enqueue and
  registration carry `clientRequestId`, and start is a CAS.
- `<ConnectivityBanner>` uses `onlineManager` plus `useIsMutating` and shows:
  *"Sin conexión — los cambios se enviarán al reconectar"*, *"Enviando…"*, and *"Reintentar"* after the final
  failure.
- The submit button is disabled while a submission is pending (no double-tap duplicates, plus the idempotency
  key as a backstop). The `clientRequestId` is generated **once per form instance**, not per click.
- The new-patient form persists its Formik values to `sessionStorage`, keyed by `clientRequestId`, and clears
  them on success. A phone that reloads after losing signal keeps what was typed.
- Search is disabled offline (*"Necesitas conexión para buscar"*). The queue shows its last snapshot with
  *"Actualizado hace 2 min"* derived from `dataUpdatedAt`.
- Deferred, as an open question: persisting the mutation queue across a full app kill
  (`persistQueryClient` + IndexedDB) and a PWA install.

---

## 8. Auth seam

The other developer's module satisfies this file. These flows depend on nothing else from it.

```ts
// src/lib/auth/current-user.ts   ('server-only')
export type CurrentUser = { id: string; displayName: string; role: UserRole }
export async function getCurrentUser(): Promise<CurrentUser | null>       // reads session cookie
export async function requireUser(): Promise<CurrentUser>                 // throws UnauthenticatedError

// src/lib/auth/permissions.ts    (isomorphic — UI hides buttons with it)
export const PERMISSION = {
  INTAKE_REGISTER: 'intake:register',
  QUEUE_VIEW: 'queue:view',
  QUEUE_ATTEND: 'queue:attend',
  QUEUE_MANAGE: 'queue:manage',
} as const
export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION]
export function can(user: Pick<CurrentUser, 'role'>, p: Permission): boolean
```

- Flow code calls **only** `requireUser()` (inside `route()` and the `(clinic)/layout.tsx` RSC gate) and
  `can()`. The `ROLE_PERMISSIONS` map in `permissions.ts` is the single plug-in point for roles.
  My proposed defaults: students → register/view/attend; docentes and coordination → plus manage.
- Services receive `actor: Pick<CurrentUser, 'id'>` purely for attribution (`registeredById`,
  `startedById`). **Services don't do authorization.** That stays at the route boundary, so integration tests
  call services directly.
- Until auth lands, a stub returns a fixed dev user when `AUTH_DEV_STUB=true`. That flag goes through
  `EnvConfigService` (this is the "second env var" that triggers creating `src/lib/config`) and **throws at boot
  if enabled in production**.
- `displayName` is needed for "Ana López ya está atendiendo…". If auth won't provide it, the conflict message
  drops the name.
- Optimistic redirect for unauthenticated users can live in `proxy.ts` (Next 16's renamed middleware), but the
  real check stays in `requireUser()`. That's auth's call; we don't need it.

---

## 9. Conflicts with the existing tech stack / repo

1. **Vercel build will fail as-is.** `.gitignore` excludes `src/generated/prisma`, and there's no
   `postinstall`/build step running `prisma generate`. Add `"postinstall": "prisma generate"`.
2. **Neon connections.** Use the **pooled** URL at runtime and a **direct** URL for `prisma migrate`
   (`prisma.config.ts` currently uses `DATABASE_URL` for both). Keep the `pg` pool small (`max: 3`). Pin the
   Vercel function region to the Neon region. Neon's scale-to-zero means the first request on a Monday morning
   pays a ~0.5–1 s cold start, which is acceptable; otherwise lengthen the suspend timeout during clinic hours.
3. **Real-time.** No websockets on Vercel, and no `LISTEN/NOTIFY` through Neon's pooler, hence polling (§5).
4. **Server time is UTC.** Never use `new Date()` to decide "today". Add `src/lib/clock.ts`
   (`clinicToday()`, `now()`, TZ `America/El_Salvador`) and inject it into the queue service for tests.
5. **Schema contradicts the domain** (the brief already knows this). Specifically:
   - `Owner.email` is required and unique, and `fullName` is a single field (searching by *apellido* needs a split).
   - There's no DUI.
   - `Patient.ownerId` is 1:1.
   - `sex` is free text.
   - `RODENT` is missing.
   - `MedicalRecord.diagnosis` is **required**, which contradicts an "empty expediente". "Expediente" in clinic
     vocabulary is the *patient file* (Patient + recordNumber + history), while `MedicalRecord` is a per-visit
     note. Don't create a `MedicalRecord` row at hand-off.
6. **`Appointment` ≠ walk-in queue.** Appointments are scheduled and have `scheduledAt`, while the clinic is
   walk-in only. Don't overload them: `Visit` is the walk-in entity, and appointments stay dormant (or are
   removed) until scheduling is a real requirement.
7. **The standards' file layout (`src/actions`, `src/types`, `src/components`) vs. the modular monolith.**
   Reconcile it as in §10. There's no `src/actions` (no Server Actions), and shared Zod lives in
   `modules/*/schema`, not `src/types`.
8. **Server Actions.** Sequential per-client dispatch, plus no abort, polls or `signal`, so they're unsuitable
   for search and polling. The stack doc already says Route Handlers.
9. **Existing code violates current standards.** These get fixed in the rename slice:
   - `patientSpeciesSchema = z.enum(["DOG", …])` duplicates the Prisma enum as bare literals (typed-constants);
     use `z.enum(PatientSpecies)`.
   - Zod 3-style `z.string().email()` / `.uuid()` are deprecated in Zod 4; use `z.email()` / `z.uuid()`.
   - `globals.scss` uses raw hex (scss-variables); create `src/styles/_variables.scss`.
   - `src/lib/prisma.ts` reads `process.env` directly; move it into `EnvConfigService` once that exists.
10. **Missing tooling:** `server-only`, Vitest, Playwright, `@sentry/nextjs`, `@testing-library/react`.
    There's no `test` script.
11. **Dark mode by `prefers-color-scheme`.** Outdoors in sunlight, a high-contrast light theme reads better.
    Triage must never rely on color alone: show a text label ("Rojo"), an icon or shape, and AA contrast.
12. **Formik + Zod 4.** `zod-formik-adapter` lags Zod 4. Write a 15-line `src/lib/forms/zod-to-formik.ts`
    (`toFormikValidate(schema)`) instead of adding a dependency.

---

## 10. Folder layout

```
src/
  app/
    (clinic)/                         # authenticated area; layout does requireUser()
      layout.tsx  clinic-layout.module.scss       # header, ConnectivityBanner, bottom nav (Cola / Llegada)
      intake/
        page.tsx  intake.module.scss              # RSC shell
        _components/
          IntakeSearch.tsx            intake-search.module.scss
          SearchResultItem.tsx        search-result-item.module.scss
          AttachToQueuePanel.tsx      attach-to-queue-panel.module.scss    # motivo chips + triage
          NewPatientForm.tsx          new-patient-form.module.scss
          EnqueuedConfirmation.tsx    enqueued-confirmation.module.scss
        _hooks/
          useIntakeSearch.ts  useRegisterArrival.ts  useRegisterNewPatient.ts
      queue/
        page.tsx  queue.module.scss                # RSC prefetch + HydrationBoundary
        _components/
          QueueList.tsx  QueueEntryCard.tsx  NextPatientButton.tsx  (+ sibling .module.scss each)
        _hooks/
          useStartVisit.ts  useStartNext.ts
      patients/[patientId]/page.tsx   # PLACEHOLDER hand-off target (expediente) — out of scope
    api/
      intake/search/route.ts
      intake/arrivals/route.ts
      intake/registrations/route.ts
      queue/route.ts
      queue/next/route.ts
      queue/visits/[visitId]/route.ts            # PATCH
      queue/visits/[visitId]/start/route.ts
      queue/visits/[visitId]/release/route.ts
      queue/visits/[visitId]/cancel/route.ts
      guardians/…  patients/…                     # renamed/existing CRUD
  components/ui/                      # shared primitives, no barrel: TriageBadge, Chip, ChipGroup,
                                      # Button, TextField, Toast, ConnectivityBanner (+ .module.scss)
  hooks/
    useQueueSnapshot.ts               # shared by queue page + post-enqueue position
    useDebouncedValue.ts  useNow.ts
  i18n/es/
    common.ts  intake.ts  queue.ts  enums.ts  errors.ts
  lib/
    api-client.ts                     # fetch wrapper: JSON, signal, ApiError parsing, Zod-validated responses
    query-keys.ts                     # queueKeys, intakeKeys
    routes.ts                         # ROUTES (typed-constants standard)
    clock.ts
    auth/current-user.ts  auth/permissions.ts  auth/dev-stub.ts
    config/index.ts  config/schemas/{database,auth}.config.ts
    errors/codes.ts  errors/domain-error.ts
    http/route.ts
    forms/zod-to-formik.ts
    text/normalize.ts                 # accent-strip/lowercase, digitsOnly, formatDui, maskDui
    prisma.ts
  modules/  (see §2)
  styles/_variables.scss  _mixins.scss   # tokens (triage colors, breakpoints, tap target) + from()/hover-capable/motion-ok
  components/shell/AppShell.tsx  app-shell.module.scss   # bottom nav (phone) / sidebar (desktop)
tests/
  integration/  (vitest, real Postgres)
  e2e/          (playwright)
```

URL paths are English (`/intake`, `/queue`) and come from `ROUTES`. Users never type them, and the bottom-nav
labels are Spanish. The leading `_` keeps those folders private (not routes) and satisfies BEM co-location.

---

## 11. Spanish UI copy organization

```ts
// src/i18n/es/enums.ts
import { TriageLevel, VisitReason, PatientSpecies, PatientSex } from '@/generated/prisma/enums'
export const TRIAGE_LABEL = { RED: 'Rojo', YELLOW: 'Amarillo', GREEN: 'Verde' } satisfies Record<TriageLevel, string>
export const REASON_LABEL = { CONSULTATION: 'Consulta', EMERGENCY: 'Consulta de emergencia', … } satisfies Record<VisitReason, string>
export const SPECIES_LABEL = { DOG: 'Canino', CAT: 'Felino', BIRD: 'Ave / Psitácido', RABBIT: 'Conejo', RODENT: 'Roedor', OTHER: 'Otro' } satisfies Record<PatientSpecies, string>

// src/i18n/es/intake.ts
export const intakeCopy = {
  searchPlaceholder: 'Buscar por mascota, responsable, DUI o teléfono',
  searchHint: 'Busca primero — así evitamos duplicar un paciente que ya existe.',
  attachTitle: (pet: string) => `Adjuntar ${pet} a la cola`,
  enqueued: (pet: string, pos: number) => `${pet} agregado a la cola — posición ${pos}`,
  emergencySuggestion: 'Motivo de emergencia detectado — se sugiere triage Rojo',
  …
} as const

// src/i18n/es/errors.ts
export const ERROR_COPY = { ALREADY_IN_QUEUE: 'Este paciente ya está en la cola de hoy.', … } satisfies Record<ErrorCode, string>
```

- `satisfies Record<Enum, string>` makes a missing label a **compile error** when a new enum value is added.
- Interpolated strings are functions, not template placeholders: they're type-checked and need no runtime.
- Zod validation messages: schemas stay language-neutral. The client maps `issue.code` plus the field to
  Spanish through `formErrorCopy` in `common.ts`; Zod 4's `z.config(z.locales.es())` covers generic messages
  as a fallback.
- Dates and wait times use one module-level `Intl.DateTimeFormat('es-SV', { timeZone: 'America/El_Salvador' })`,
  and `Intl.RelativeTimeFormat('es')` for "hace 12 min".
- Copy is the only place Spanish appears. ESLint can enforce part of this: a `no-restricted-syntax` rule
  disallowing JSX string literals in `src/app/**` (allowing them in `src/i18n`).
- Moving to `next-intl` later is mechanical: the objects become message JSON.

---

## 12. Mobile-first responsive design

Most steps happen on phones (the walker outdoors, students taking patients), and some on desktops (the
coordination desk watching the queue). The rule: **one component tree, adapted with CSS.** There's no UA
sniffing, no `useMediaQuery` deciding what to render, and no device-specific routes. That way the server HTML
always matches the client, there's no hydration mismatch, no layout flash, and only one thing to test.

### Breakpoint tokens + mixins (extends `src/styles/_variables.scss`, per scss-variables)

```scss
// src/styles/_variables.scss
$bp-md: 48rem;   // 768px  — large phone landscape / small tablet
$bp-lg: 64rem;   // 1024px — desktop: sidebar shell, two-column screens
$bp-xl: 80rem;   // 1280px — wide desktop: cap content width
$content-max: 72rem;
$tap-target: 3rem;          // 48px minimum hit area (outdoor, one-handed, gloves)
$bottom-nav-height: 3.5rem;

// src/styles/_mixins.scss
@use 'variables' as *;
@mixin from($bp) { @media (min-width: $bp) { @content; } }   // mobile-first: min-width ONLY
@mixin hover-capable { @media (hover: hover) and (pointer: fine) { @content; } }
@mixin motion-ok { @media (prefers-reduced-motion: no-preference) { @content; } }
```

- Base styles are written for the phone. `@include from($bp-lg)` layers on the desktop styles. There are no
  `max-width` queries, which keeps the cascade one-directional.
- Under the BEM standard, media queries may be **nested inside their flat selector**, so this fits as is:
  `.queue__list { display: grid; @include from($bp-lg) { grid-template-columns: 1fr 1fr; } }`.
- Add `src/styles/_mixins.scss` alongside `_variables.scss` and mention it in `scss-variables.md`. That's a
  one-line standards update.
- Use **container queries** (`container-type: inline-size`) for the reusable cards (`QueueEntryCard`,
  `SearchResultItem`). They adapt to the space they're given (bottom-sheet panel vs. desktop column) rather than
  to the viewport.
- Use spacing and font-size in `rem`. Fluid type can use `clamp()` sparingly for headings only. Inputs stay at
  ≥ 16px.

### App shell: `(clinic)/layout.tsx` → `AppShell`

- **Markup:** one `<nav class="app-shell__nav">` with the same links (Cola, Llegada, later Pacientes), rendered
  once.
- **Phone:** fixed bottom bar. It's `position: fixed; bottom: 0`, with
  `padding-bottom: env(safe-area-inset-bottom)` and icons + short labels at ≥ `$tap-target`. `<main>` gets
  `padding-bottom: calc($bottom-nav-height + env(safe-area-inset-bottom))`.
- **Desktop (`from($bp-lg)`):** the same `<nav>` becomes a left sidebar through CSS Grid
  (`grid-template-columns: 15rem 1fr`), and labels show in full.
- Needs `viewport` metadata, exported from the root layout in Next 16 (`export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor }`), so `safe-area-inset` works on iPhones.
- Use `100dvh` (not `vh`) for full-height layouts, so the mobile URL bar doesn't cause jumps.
- The active link uses `usePathname()`, which is identical on server and client, so there's no mismatch.

### Per-screen adaptation (all CSS; same components)

| Screen | Phone | Desktop |
|---|---|---|
| Llegada: search | The field is centered; on focus it moves to the top (sticky) and results fill below. | The field is top-aligned from the start (the "move up" animation is phone-only via `@include from($bp-lg)` reset), with results in a column at most `40rem` wide. |
| Llegada: attach panel / new-patient form | A **bottom sheet** over the results (`position: fixed; inset: auto 0 0`), with the primary button sticky at the thumb's reach. | The same element in a **right-hand column** next to the results (`position: static` inside a 2-col grid), so the list stays visible. |
| Cola | One column of cards, with "Atender siguiente" as a sticky bottom action above the nav. | Two columns: *En espera* \| *En atención* (status board for the desk). Rows are denser and the action sits inline in the header. |
| Expediente placeholder | Stacked | Header + content column |

The sheet vs. column difference is CSS only. The panel is always rendered in the same DOM position (after the
results list), and focus moves to its heading when opened, so screen-reader order matches on both layouts.
**No screen needs a different component per device.** If one ever does (for example a large desktop data
table), render both and toggle with CSS `display`. Only reach for `next/dynamic` + `matchMedia` after mount,
with an SSR-safe default, if the hidden variant is heavy. Neither of our flows has such a case.

Interaction details that differ by input type, not by viewport:
- Hover styles go inside `@include hover-capable` (no sticky hover on touch).
- The keyboard on desktop: `/` focuses the search, `Enter` picks the first result, and `Esc` closes the panel.
  These are pure event handlers, harmless on phones.

### Performance budget: low-end Android (e.g. Moto E / Galaxy A0x class) on 3G/4G

| Metric (Lighthouse mobile preset, Slow 4G, 4× CPU) | Budget |
|---|---|
| JS transferred for `/intake` or `/queue` (gzip, incl. framework) | **≤ 170 KB**; feature code itself ≤ 30 KB |
| CSS per route | ≤ 20 KB |
| LCP | ≤ 2.5 s |
| INP (typing into search, tapping Iniciar) | ≤ 200 ms |
| CLS | ≤ 0.05 |
| `/api/queue` payload | ≤ 15 KB for 80 entries (then 304s via ETag) |
| Search response | ≤ 5 KB for 15 results; p95 server time ≤ 150 ms |

How we stay inside the budget:
- Pages are RSC shells, and only the interactive islands are `'use client'`.
- Dependencies: no icon font and no UI kit. Icons are inline SVG components; there's no date library (use
  `Intl`) and no animation library.
- The new-patient form (Formik) is `next/dynamic`-loaded when "Registrar nuevo" is tapped. It's the heaviest
  island and many arrivals never open it.
- Fonts: system font stack (`system-ui`), so no webfont download outdoors.
- Long queue lists use `content-visibility: auto` (standard 5.3).
- Enforcement: run Lighthouse CI (`@lhci/cli`) in CI against `next start` with budgets in
  `lighthouserc.json`, plus `@next/bundle-analyzer` behind `ANALYZE=true`. The "slow network" e2e uses
  Playwright's CDP throttling on Pixel 7.

### Readability outdoors

- Default to the light theme regardless of the OS dark mode.
- Body text ≥ 16px, contrast ≥ AA (aim AAA for the triage badges).
- Triage is always a label + shape, not color alone.

---

## 13. Testing strategy

**Tooling:** Vitest (unit + integration, two projects), `@testing-library/react` for component logic, and
Playwright for e2e. Integration and e2e both use a `veterinaria_test` database in the same docker-compose
Postgres (`DATABASE_URL` overridden). `globalSetup` runs `prisma migrate deploy`, and each test truncates
tables with `TRUNCATE … RESTART IDENTITY CASCADE`.

**Unit (fast, no DB):**
- `classifyQuery`: DUI with and without the dash, 8-digit phones, digit prefixes, emails, accented text, and
  whitespace.
- `normalize`, `formatDui` / `maskDui`, `formatRecordNumber`.
- `queue-order` comparator and position (triage rank, then arrival), and `suggestTriage`.
- `route()` wrapper error mapping (DomainError → status/code; unknown errors re-thrown).
- `zod-to-formik`, and exhaustiveness of the copy catalogs (one test iterating each Prisma enum).
- Hooks: `useIntakeSearch` doesn't fire under 2 chars, debounces, and aborts (mocked fetch with fake timers).

**Integration (real Postgres; services and route handlers invoked directly):**
- Search: matches by pet name, guardian last name, DUI, phone, and email. Multi-token narrowing works. Accent
  insensitivity ("Lopez" finds "López"). Soft-deleted rows are excluded. The limit is respected.
  `activeVisitToday` is set.
- `registerNewPatient`: creates guardian, link, patient, record number and visit atomically. A forced failure
  rolls everything back with no counter gap. `GUARDIAN_DUI_EXISTS` works.
- **Races:**
  - `Promise.all` of 2 `start(sameId)` → exactly one success and one `VISIT_ALREADY_STARTED`.
  - 5 parallel `startNext()` with 5 waiting → 5 distinct visits.
  - 10 parallel same-species registrations → 10 distinct, consecutive numbers.
  - Two `enqueue`s of the same patient with different `clientRequestId` → one `ALREADY_IN_QUEUE`.
  - The same `clientRequestId` twice → the same visit back.
- Clock: a fixed `clinicToday`. Visits from yesterday don't appear, and 23:30 local isn't "tomorrow".

**E2E (Playwright, against `next build && next start` with `AUTH_DEV_STUB=true`). Three projects:
`phone-android` (`devices['Pixel 7']`), `phone-ios` (`devices['iPhone 13']`, WebKit) and `desktop`
(`devices['Desktop Chrome']`, 1440×900). Every flow spec runs in all three. Assertions use roles and labels,
never layout-specific selectors, so one spec covers both layouts. Layout-specific checks live in a small
`responsive.spec.ts`:** the nav is a bottom bar on phones and a sidebar on desktop, the attach panel is a
sheet on phones and a column on desktop, there's no horizontal scroll at 360px (`scrollWidth <= clientWidth`),
and tap targets are ≥ 48px on phones.


1. *Flow 1, existing patient:* the search field moves to the top on focus. Typing "cane" → results → pick
   "Canela (C-26-0012)" → chips + triage → "Agregar a la cola" → confirmation with position.
2. *Flow 1, new patient:* no match → "Registrar nuevo" → minimal form → choosing "Consulta de emergencia" sets
   triage to Rojo → submit → the confirmation shows the new expediente number.
3. *Flow 2, multi-phone:* context A is on `/queue` while context B registers an arrival; the entry appears on A
   within 7 s (`expect.poll`). The Rojo entry is ordered above the earlier Verde one.
4. *Conflict:* A and B both tap "Iniciar atención" on the same entry. One navigates to the expediente, the other
   sees the "ya está atendiendo" toast.
5. *Hand-off:* a first-visit patient lands on the expediente placeholder showing the empty state; a returning
   patient lands on the same route with history.
6. *Flaky network:* `context.setOffline(true)` → submit → the banner shows → `setOffline(false)` → exactly one
   queue entry exists (API check).
7. A smoke run of `@axe-core/playwright` on both pages (contrast matters outdoors).
8. *Multi-device realism:* in the queue-sync test (3), context A is `desktop` (coordination desk) and context B
   is `phone-android` (the walker).

CI (GitHub Actions, a Postgres service container): lint → typecheck → unit → integration → e2e (all three
projects; Pixel 7 + desktop are required checks) → Lighthouse CI budgets on `/intake` and `/queue`.

---

## 14. Phased build plan (each line ≈ one PR, built from granular Conventional Commits)

**Phase 0 — groundwork**
1. `build: add postinstall prisma generate, server-only, vitest, playwright; test scripts`
2. `feat(config): add EnvConfigService with database + auth schemas; move prisma.ts onto it`
3. `feat(lib): add clock (clinic timezone), text normalizers, routes, error codes + DomainError, route() wrapper, api-client`
4. `feat(auth): add CurrentUser/permissions seam with dev stub (throws in production)`
5. `style: add _variables.scss tokens (incl. triage colors, breakpoints) + _mixins.scss; migrate globals.scss off raw hex`
5b. `feat(app): responsive AppShell (bottom nav → sidebar), viewport metadata, safe-area, light theme default`
5c. `test(e2e): playwright projects phone-android/phone-ios/desktop + responsive.spec for shell`

**Phase 1 — data**

6. `refactor!: rename owners module to guardians; split name, optional email, DUI; migrate handlers to new error shape`
7. `feat(db): patient_guardians link, PatientSex/RODENT enums, normalized name columns, record number counter`
8. `feat(db): visits table, triage/reason/status enums, partial unique + trigram indexes (raw SQL)`
9. `feat(patients): createWithRecordNumber with per-prefix-year counter` + integration race test
10. `chore(db): seed script with realistic duplicate names (5× Canela, 3× Chelita) and shared guardians`

**Phase 2 — Flow 1 backend → UI**

11. `feat(intake): classifyQuery + search repository/service + POST /api/intake/search` (unit + integration)
12. `feat(visits): queueService.enqueue with idempotency + ALREADY_IN_QUEUE`
13. `feat(intake): register arrival + register new patient endpoints (single transaction)`
14. `feat(i18n): es catalogs (common, enums, intake, errors) + exhaustiveness test`
15. `feat(ui): base primitives (Button, Chip/ChipGroup, TriageBadge, TextField, Toast)`
16. `feat(intake): search screen with focus animation, debounced results, keepPreviousData`
17. `feat(intake): attach-to-queue panel (motivo chips, triage, emergency → Rojo suggestion)`
18. `feat(intake): new-patient minimal form (Formik + shared Zod, sessionStorage draft, DUI conflict → reuse)`
19. `test(e2e): flow 1 existing + new patient on mobile viewports`

**Phase 3 — Flow 2**

20. `feat(visits): getSnapshot + GET /api/queue (sorted, serverTime)`
21. `feat(queue): queue page with RSC prefetch + HydrationBoundary + 5 s polling + wait times`
22. `feat(visits): start (CAS) + startNext (SKIP LOCKED) + release endpoints` + race integration tests
23. `feat(queue): Iniciar atención / Atender siguiente with optimistic move, 409 toast, hand-off navigation`
24. `feat(patients): expediente placeholder page (header + empty state for first visit)`
25. `feat(queue): edit triage/motivo (version CAS) + cancel (no-show/left/duplicate)`
26. `test(e2e): multi-context queue sync + start conflict`

**Phase 4 — hardening**

27. `feat(app): QueryClient defaults, ConnectivityBanner, offline-paused mutations` + offline e2e
28. `perf(queue): ETag/304 on GET /api/queue`
28b. `build: lighthouse CI with performance budgets; bundle analyzer behind ANALYZE`
29. `chore(observability): wire @sentry/nextjs per standard (no PII; tag feature=intake|queue)` *(can move earlier)*

Slices 1–10 don't depend on the auth developer. Slices 11+ only need the §8 interface, which the stub satisfies.

---

## Open questions

1. **Is the person standing in line always linked to the patient, or a per-visit "brought by" only?**
   *Default:* `Visit.broughtByGuardianId` per visit, also upserted into `PatientGuardian` (non-primary), so they
   become searchable next time. *Why:* the brief says records may be "under whoever brought it first", so
   future searches must find them.
2. **Is DUI required for new responsables?** *Default:* optional, but strongly prompted, and phone required if
   DUI is missing. *Why:* minors, foreigners and people without their DUI on them would otherwise block
   registration in the street; DUI-or-phone keeps at least one contact for WhatsApp results.
3. **Expediente numbering: is the sequence per species per year (`C-26-0134`, `F-26-0001`) or global per
   year?** And what do the prefixes D and R mean (Conejo vs Roedor)? *Default:* per species+year as the
   prototype shows, with C=Canino, F=Felino, A=Ave, D=Conejo, R=Roedor, X=Otro. *Why:* it matches the prototype;
   the clinic must confirm before the first real number is issued, because numbers are immutable.
4. **Should vaccination and deworming be a separate fast lane rather than sorting under Verde?** *Default:*
   one queue sorted by triage, with a filter chip "Solo vacunas/antiparasitario", so a dedicated person can work
   that subset. *Why:* the meeting said vaccinations shouldn't wait behind consultations. A filter delivers
   that without a second state machine, and we can split later.
5. **Who may change triage, cancel or reorder?** *Default:* students can register and attend; docentes and
   coordination can also edit triage and cancel. No manual drag-reordering. *Why:* triage is a clinical
   judgment and reordering by hand undermines its fairness; triage edits cover the legitimate cases.
6. **Is "first arrival" order the order of registration on the phone, or physical line order?** *Default:*
   `arrivedAt` = registration time. *Why:* the walker registers people in line order, so these coincide, and
   adding a manual "arrived at" field adds friction.
7. **What happens to entries still WAITING or IN_ATTENTION at end of day?** *Default:* a lazy close on the
   next read: anything with `serviceDate < today` and WAITING becomes CANCELLED/NO_SHOW, and IN_ATTENTION is left
   for the consultation module to close. No cron. *Why:* Vercel cron is available but unnecessary for twice a
   week; the queue view only shows today anyway.
8. **Is a 5-second update delay between phones acceptable?** *Default:* yes. *Why:* staff take one patient at
   a time and the CAS prevents double-claims, so latency only affects how fresh the view is, not correctness.
9. **How many phones and how bad is the signal at the line?** *Default:* assume ≤ 10 devices and intermittent
   3G/4G, with no offline outbox that survives an app kill. *Why:* if the walker regularly has no signal for
   minutes, we should prioritize `persistQueryClient` + IndexedDB and a PWA install (Phase 4+), and that changes
   effort.
10. **Can a first-visit patient be registered with only the pet name and one responsable name?** *Default:*
    required: responsable first and last name, DUI-or-phone, pet name, species, at least one motivo, and triage.
    Sex defaults to "No especificado". *Why:* it matches the prototype's "lo mínimo para empezar" while keeping
    one contact channel. Everything else is completed later in the expediente.
11. **May we drop or ignore the `Appointment` model and the `MedicalRecord.diagnosis NOT NULL` constraint?**
    *Default:* leave `Appointment` untouched and unused; don't create MedicalRecords at hand-off; make
    `diagnosis` nullable in the consultation team's work. *Why:* they model scheduled care and finished notes,
    neither of which these flows produce.
12. **Do staff use shared clinic phones or their own?** *Default:* their own, each with a personal login.
    *Why:* attribution (`registeredById` / `startedById`) and the "ya lo está atendiendo Ana" message only
    make sense per person. A shared device would need a quick user switch, which is auth's design.
13. **Is it acceptable to show the full DUI in search results?** *Default:* masked (`••••4567-8`), with
    the full DUI only on the expediente. *Why:* phones are used in public; the last digits are enough to
    disambiguate.
14. **English URL paths (`/intake`, `/queue`) or Spanish (`/llegada`, `/cola`)?** *Default:* English, from
    `ROUTES`. *Why:* paths are code under the language rule and users navigate by tapping; it's trivial to flip
    in one file if the clinic wants shareable Spanish links.
15. **Which desktop tasks matter on day one, and what hardware do the phones have?** *Default:* desktop =
    queue status board + intake at the front desk; phones = low-end Android over mobile data (budget in §12).
    *Why:* that sets the two-column queue layout as the desktop priority and justifies the 170 KB JS budget. If
    the coordination desk projects the queue on a TV, add a read-only "wall" view.
