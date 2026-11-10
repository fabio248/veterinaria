# Arrival & Queue — consolidated plan (draft v0, 2026-11-10)

Scope: **Flow 1 — Registrar llegada** (find or create a patient at the door, enqueue it) and
**Flow 2 — Cola** (today's queue, call next, hand off to the expediente). Auth is out of scope; these
flows consume a small `currentUser` / `can()` seam that the auth workstream will satisfy.

Detailed proposals (this plan wins where they disagree):
- [`ux.md`](./ux.md) — screens, states, Spanish copy, phone + desktop wireframes, responsive system
- [`data-model.md`](./data-model.md) — Prisma schema, expediente numbering, search SQL, dedupe
- [`architecture.md`](./architecture.md) — modules, API, polling, concurrency, auth seam, tests, build slices

Language rule: code, identifiers, DB, internal docs → English. Every user-facing string → Spanish
(es-SV), from typed catalogs.

## 1. The flows in one paragraph each

**Registrar llegada (phone first).** A student walks the outdoor line. The screen opens with one large
centered search field; on focus the *same* input animates to the top and results stream in below
(250 ms debounce, ≥ 2 chars). One field accepts anything — pet name, responsable name/surname, DUI,
phone, email, expediente number — classified server-side, accent/case/order-insensitive. Rows
disambiguate same-named pets (species, sex, expediente, last responsable with masked phone, breed /
age / last visit, and *which field matched*); ≥ 3 same-name hits show a hint telling the student what to
ask next. Tapping a result opens the attach panel (bottom sheet on phone, side column on desktop):
motivo chips (multi) + triage (Verde/Amarillo/Rojo, suggested from motivo — emergency ⇒ Rojo) →
«Agregar a la cola». No match ⇒ «Registrar nuevo paciente», a 6-field form prefilled from the search
text; DUI/phone are checked against existing people on blur. Success shows the **turn number** large
(«Dígale al responsable: turno 14») with a short undo window.

**Cola (phone + desktop).** Today's queue ordered by triage tier, then arrival time (derived, never
stored). Each row: turn number, pet, triage badge, responsable · motivo, note, live wait time, and
whether an expediente already has history («Primera visita» otherwise). Sticky «Atender siguiente»
on phone; a detail sheet holds the rest (Iniciar atención, cambiar triage/motivo, no se presentó +
reintegrar, quitar with reason). «Iniciar atención» claims the entry atomically, creates a minimal
`Visit`, and navigates to the patient's expediente — which always exists, because the number is issued
at registration. On desktop the queue is a table with a detail/expediente split pane.

## 2. Decisions (resolving conflicts between the three proposals)

| Topic | Decision | Note |
|---|---|---|
| Person model | One **`Person`** (table `people`) for owners and responsables; **`PatientPerson`** M:N with `role ∈ {OWNER, RESPONSIBLE}` and one primary contact per patient. Module `people` replaces `owners`. | Arch proposed `guardians`; one neutral entity avoids duplicate search/dedupe. |
| Who brought it | `QueueEntry.broughtById` per visit; auto-linked as RESPONSIBLE if not already linked, so they're searchable next time. | All three agree. |
| Person fields | `firstNames`, `lastNames`, `dui` (optional, unique when present, 9 digits, check digit validated), `PersonPhone[]` (normalized digits, `isWhatsApp`), optional non-unique `email`. | |
| Expediente number | **Superseded by §6 round 2.** Suggested `YYYY-n` per-year counter (e.g. `2026-17`), overridable by hand (letters allowed, sanitized), unique case-insensitively, editable later. No species prefix. | PO answer 2026-11-10. |
| Queue tables | `ClinicDay` (one per date in `America/El_Salvador`, holds the turn counter) + `QueueEntry` (status `WAITING → CALLED → IN_CONSULTATION → DONE`, or `NO_SHOW` / `CANCELLED`; triage; `reasons[]`; `turnNumber`; `arrivedAt`; `registeredById`; `version`). `Visit` is a separate minimal row created on «Iniciar atención». | Arch had queue-as-Visit; kept separate so the consultation team owns `Visit` and the queue can hold placeholders. |
| One entry per patient per day | **Superseded by §6.** A pet may enter the queue more than once a day. | PO answer 2026-11-10. |
| Modules | `people`, `patients`, `queue` (ClinicDay/QueueEntry + state machine), `visits` (stub owned later by consultation), `intake` (orchestration only: search + register-arrival use cases, no tables). | |
| Transport | Route Handlers + TanStack Query; RSC for page shells, auth gate and queue prefetch. No Server Actions for these flows. | |
| Search | `POST /api/intake/search` (PII never in URLs/logs). App-maintained normalized columns + `pg_trgm` GIN; token-wise best-match ranking with a pet+person bonus; ≤ 15 results grouped by patient; flags pets already in today's queue. | |
| Live updates | Poll every 5 s while visible + refetch on focus/reconnect + invalidate after own mutations; ETag/304 later. | Vercel + Neon rule out websockets/LISTEN. |
| Concurrency | Compare-and-swap on every transition; «Atender siguiente» uses `FOR UPDATE SKIP LOCKED`; loser gets 409 naming who took it; `clientRequestId` idempotency on enqueue/register. | |
| Offline | Mutations pause offline and replay on reconnect; banner; form draft in `sessionStorage`. No IndexedDB/PWA in v1. | Placeholder «Anotar sin buscar» → Q9. |
| Responsive | Mobile-first `min-width` breakpoints 360 / 480 / 768 / 1024 / 1440, `@mixin from($bp)`, pointer-based density, CSS-only adaptation (no UA sniffing), bottom nav → sidebar, 48 px targets (56 px primary), light theme forced on these screens, JS ≤ 170 KB, LCP ≤ 2.5 s on Slow 4G. | |
| UI copy | Typed `as const` catalogs in `src/i18n/es/*.ts`, enum labels `satisfies Record<Enum, string>`; API returns error codes, client maps to Spanish. | UX suggested per-module `copy.es.ts`; one `src/i18n` tree wins. |
| Auth seam | `getCurrentUser()` / `requireUser()` / `can(user, PERMISSION.X)`; dev stub behind an env flag that throws in production; audit columns are plain user-id strings until the `User` model lands. | |
| Existing models | Replace `Owner`; **keep** `Appointment` and `MedicalRecord` untouched (they only reference `Patient`). Regenerate the init migration — auth has added no migrations. | PO answer 2026-11-10. |

## 3. Pre-existing problems to fix along the way
- Vercel build would fail: generated Prisma client is gitignored and nothing runs `prisma generate` (add `postinstall`).
- Neon needs pooled (runtime) + direct (migrations) URLs; "today" must be computed in clinic time, not UTC.
- Zod calls use pre-v4 style; species schema hand-duplicates the Prisma enum; two error-response shapes; `globals.scss` uses raw hex.
- Not installed yet: `server-only`, Vitest, Playwright, Sentry.

## 4. Build plan (PR-sized slices)
See [`architecture.md` §14](./architecture.md) for the full list; adjusted to this plan's data model:

- **Phase 0 — groundwork:** prisma generate/postinstall, test tooling, env config, clinic clock + text
  normalizers + error codes, auth seam stub, SCSS tokens/mixins, responsive AppShell, Playwright phone+desktop projects.
- **Phase 1 — data:** `Person`/`PersonPhone`/`PatientPerson`, patient enums & normalized columns,
  expediente counter, `ClinicDay`/`QueueEntry`/`Visit`, trigram indexes, seed with realistic duplicate names.
- **Phase 2 — Flow 1:** search classify + endpoint, enqueue (idempotent), register-new (single transaction),
  es catalogs, UI primitives, search screen + transition, attach panel, new-patient form, e2e (phone).
- **Phase 3 — Flow 2:** queue snapshot endpoint, queue page + polling, start / start-next / release with
  CAS, hand-off to expediente placeholder, edit triage / no-show / cancel, multi-device e2e.
- **Phase 4 — hardening:** connectivity banner + offline-paused mutations, ETag/304, Lighthouse CI budget, Sentry (no PII).

Phases 0–1 do not depend on auth. Phases 2+ need only the seam, which the stub satisfies.

## 6. Product owner answers (2026-11-10) — these override everything above and the detailed proposals

- **Expediente number:** the system *suggests* the next number — plain numeric, zero-padded (e.g. `00001`),
  incrementing — and the user may overwrite it (the clinic has existing paper numbers). The only rule:
  **unique**. No per-species/per-year scheme, no prefixes.
- **Species:** base list plus «Otro» with free-text specify. No curated exotic list.
- **No physical color cards** at the clinic.
- **Queue order:** the list order is what staff follow, but it is **not locked** — authorized users can move
  an entry up or down (emergencies). «Pasar al frente» is allowed.
- **No fast lane** for vacunas/antiparasitario. One queue, no parallel lanes.
- **New patient minimum:** based on the top block of the paper expediente ("Datos del paciente": propietario,
  dirección, e-mail, teléfono celular, paciente, temperamento, especie, sexo, estado reproductivo, color,
  fecha de nacimiento/edad, raza) — capture only the basics at the door, the rest later.
- **DUI** masked in search results (last digits only).
- **Same pet can be in the queue more than once on the same day.**
- **Every registration must be fully undoable** (not just a 10 s window).
- **Cancel / no-show / reorder:** allowed for users with the right role (role model owned by auth).
- **No-show:** immediate on no answer, with «Reintegrar». End of day: anyone still waiting → no-show automatically.
- **Devices:** no computer at reception. Baseline = a standard iPhone / Android phone for registration and the
  queue. Reading/writing the expediente and diagnosis will often be on a computer, but **every flow must work
  on a phone**.
- **Phones:** staff's own phones, personal logins (auth out of scope).
- **Network:** cellular data only, no Wi-Fi. Retries, failure handling and **loading states are first-class**.
- **Theme:** light/dark toggle (not forced light).
- **URLs in Spanish** (`/llegada`, `/cola`, …); all code in English.
- **Migrations:** auth has none yet → regenerate init. Keep `Appointment` / `MedicalRecord` as they are.
- **Hosting:** stay on Vercel + Neon per tech-stack.md.

### Round 2 answers (2026-11-10)

- **No triage colors.** Queue order = arrival order, plus an «Emergencia» flag that places the entry at the
  top, plus manual move up/down by any authenticated user (roles may restrict this later).
- **Motivo de visita:** optional at the door (one-tap chips).
- **Expediente number:**
  - Auto-suggested as **year + per-year counter, no zero padding**, restarting each year — proposed format
    `2026-17` (confirm in review).
  - Manual numbers may contain letters and other characters: sanitized (trim, collapse spaces, uppercase)
    and unique, compared case-insensitively.
  - Editable later from the expediente.
- **New patient:** capture the basics from the paper form's top block; everything else is optional and
  completed later. **DUI optional**; when present, a wrong check digit is rejected.
- **Unknown birth date:** accept an approximate age («2 años», «8 meses») and derive an estimated birth date
  (flagged as estimated).
- **Owner vs. responsable:** the patient has an **owner**, set at the first registration. Each visit can record
  that **someone else brought it today**; that person is kept in the expediente and the pet's history.
- **Undo:** a queue entry can be cancelled at any time. A patient registered by mistake can be deleted
  (soft delete, only while it has no visits; its number is not reused).
- **Duplicate queue entry:** warn («Ya está en la cola») when the same pet is already waiting; allow anyway.
- **Theme:** follow the phone's system setting first, with a manual toggle.
- **Tablets may be used** — tablet layouts are a real target, not just tolerated.
- **Kept defaults:** Spanish URLs (`/llegada`, `/cola`, `/pacientes/[id]`), «Anotar sin buscar» placeholder
  in the last phase, 5 s polling.
- **Not tracked in ledger** — this is a team project.

## 7. Spec v1 (after review round)

The implementation-ready spec is now two documents; they supersede `ux.md`, `data-model.md`, `architecture.md`
and §1–4 above:
- [`flows-v1.md`](./flows-v1.md) — screens, states, copy, responsive layouts (review notes: [`review-ux.md`](./review-ux.md))
- [`tech-v1.md`](./tech-v1.md) — schema (validated with Prisma 7.8), API, concurrency, build slices (review notes: [`review-tech.md`](./review-tech.md))

Where they overlap, **tech-v1 wins on data/API/concurrency, flows-v1 on UX/copy.** Reconciled: no cron for
end of day (lazy sweep), integer `sortKey` + per-day lock, «Ave» in the species chips.

## 8. Team sync (notes received 2026-11-10) — impact on this spec

**Ownership.**
- Gustavo: arrival, queue, search of existing records, new patient with basic contact data (this spec).
- Fabio: auth, authorization, roles (admin view + doctors view), audit log (every record tied to a user),
  automatic deploys.
- William: consultation/clinical-history form (dynamic), work plan, servicio social documents.

**Immediate goal:** something functional to show the licenciada and staff for feedback; there is no deadline
yet. → Build a **demo milestone first** (below), harden afterwards.

**Decisions that change this spec:**
- **New patient = minimal identity + contact.** Required: owner name, pet name, species; phone prompted but
  optional. Everything else from the paper top block (temperamento, color, estado reproductivo, raza,
  nacimiento/edad, dirección, e-mail) is **not** captured at the door. It belongs to the expediente, which
  William is designing as **dynamic fields** (a default field catalog, not fixed columns). Drop the «+ Más
  datos» expander from flows-v1 §5; only the minimum lives in `Patient`/`Person` columns, because search,
  dedupe and uniqueness need them.
- **Visit is William's.** The hand-off needs only a minimal contract: `Visit { id, patientId, queueEntryId,
  status, createdById, createdAt }`. Agree it with William before Phase 1 so his dynamic form attaches to it.
- **Audit is Fabio's.** Keep `*ById` columns (plain strings until his `User` lands). `QueueEvent` stays as
  queue-domain history (who moved/reinstated an entry, shown in the UI). Confirm with Fabio whether his audit log
  subsumes it or reads from it, so we don't build two audit trails.
- **Roles:** queue actions check `can(user, PERMISSION.QUEUE_*)`; Fabio maps them to admin/doctor (and student?)
  roles. For the demo, everyone authenticated can do everything (PO round 2).
- **Severity:** the prototype's queue was "sortable by severity"; the PO dropped the color tiers for
  «Emergencia» + manual reorder. Validate this explicitly in the licenciada demo.
- **Inconsistent Drive data** (weight sometimes with "kilos", empty ages) matters for a later import of
  existing patients. Reuse the approximate-age parser and number normalizers; the import itself is a separate,
  unassigned task.

**Design system:** `agent-os/product/discovery/reference/preview_1.html` ("Vet site color system").
- **Tokens:** two layers. Layer 1 holds the primitives: crimson (crimson-700 `#8B0E13` is the UES color),
  teal accent, crimson-tinted grays, and green/amber/red/blue for feedback. Layer 2 holds the semantic tokens
  that components use: `--content-*`, `--surface-*`, `--border-*`, `--action-*`, `--feedback-*`, `--focus-ring-*`.
- **Theme:** `<html data-theme="light|dark">`, with no attribute meaning follow the OS. This matches flows-v1
  §11.2.
- **Shared rules:** one two-tone focus ring, inverted inside `data-surface="brand"`, with `forced-colors`
  support. Fonts are Figtree (sans) and Fraunces (display). Radii are 6/10/16.

How it fits the SCSS standard (scss-variables.md wants `$tokens` in `_variables.scss`, never raw hex):
- Runtime theming needs CSS custom properties. Define both layers as custom properties in
  `src/styles/_theme.scss`; it is the only file with hex values.
- `_variables.scss` exposes semantic SCSS aliases, e.g. `$surface-page: var(--surface-page)`. Components keep
  using `$tokens`, and the standard holds.
- flows-v1's `$danger`/`$triage-*` names map to `$feedback-error` etc.
- «Emergencia» uses feedback-error plus an icon plus text, never color alone. It sits close to the crimson
  primary.
- Note for the preview's author: the teal swatches rendered on the page don't match the teal CSS variables
  (e.g. `teal-50` swatch `#E8FDFA` vs. variable `#EBFAF8`). Pick one.

**Demo milestone (re-slice of tech-v1 build plan):**
1. Tokens/theme + AppShell (phone first).
2. Schema + seed with realistic duplicate names.
3. Search.
4. Register new patient + enqueue.
5. Queue list with «Emergencia», move up/down and «Iniciar atención».
6. Hand-off to a read-only expediente placeholder.
7. Polling + idempotent retries (cheap, and cellular makes them visible in a live demo).

Deferred until after feedback: «Anotar sin buscar», QueueEvent history UI, the end-of-day sweep (a manual
seed reset is enough for demos), duplicate-patient merge hints, the desktop split view. Deploy depends on
Fabio's pipeline.

### Round 3 answers (2026-11-10) — all recommended defaults accepted

1. Auto number `YYYY-n` uses the registration year; `2026-17` and `2026-0017` are distinct, with a near-match warning.
2. Hand-entered paper numbers that look like `2026-n` count as taken; the suggestion skips them.
3. «Emergencia» is one switch: pins to the top and records motivo `EMERGENCY`.
4. A reinstated no-show returns to its original place.
5. End of day is automatic (lazy sweep), no manual button.
6. Whoever started a consultation can send it back to the queue while the Visit is still empty.
7. Roles (pending Fabio): assume admin, doctor and student; for the demo every authenticated user has every
   queue permission.

## 9. Next step
Product owner answers the open questions (below / in chat) → a review round by fresh agents against
this plan and the answers → v1 of the spec → ledger tasks per slice.
