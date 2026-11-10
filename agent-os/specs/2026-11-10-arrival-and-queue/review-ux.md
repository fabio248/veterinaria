# Review — ux.md + plan.md against the PO answers (§6, rounds 1–2)

Reviewer: product/UX. Date: 2026-11-10. Scope: Flow 1 «Registrar llegada», Flow 2 «Cola», up to the
hand-off into the expediente. Authority order: **plan.md §6 round 2 > §6 round 1 > plan §1–5 > ux.md /
data-model.md / architecture.md**. The fixed spec is [`flows-v1.md`](./flows-v1.md).

Severity: **S1** = wrong behavior / data-integrity risk, must change before build · **S2** = real
friction or a gap that will surface in week one · **S3** = polish, consistency, docs hygiene.

---

## 1. Must change (contradicts §6)

| # | Sev | Where | What's wrong | Change |
|---|---|---|---|---|
| 1.1 | S1 | ux §0, §2.8, §3.1–3.4, §6.5, §8, §9, §11; plan §1, §2 "Queue tables"; data-model §3 ordering | **Triage (Verde/Amarillo/Rojo) is everywhere**: segmented control in S2/S3, tiered sort, badges, `$triage-*` tokens, the `T` shortcut, «Cambiar triage», «Posición 9 · ● Verde» on S4, the a11y row name. Round 2: *no triage colors*. | Remove triage entirely. Order = arrival order, with an «Emergencia» flag that pins to the top, plus manual Subir/Bajar/Pasar al frente. |
| 1.2 | S1 | data-model "Ordering: computed, not stored"; plan §1 "derived, never stored" | Manual move up/down **cannot** be derived from `arrivedAt`. Without a stored order key, reorder has no home. | Add a stored `sortKey` (fractional rank, set to "end of list" on enqueue), plus `isEmergency` and `emergencyAt`. Display = emergencies group, then the rest, each by `sortKey`. See flows-v1 §7.2. |
| 1.3 | S1 | ux §2.7 "There is no add anyway"; data-model §5 enqueue step 2 (409 / re-activate) | **Blocks a second entry for the same pet on the same day.** PO: allowed, with a warning. The data-model's silent *re-activate a NO_SHOW/CANCELLED entry* also contradicts this. | Warning sheet with «Agregar de todos modos». For a no-show today, offer «Reintegrar» first (flows-v1 §8). |
| 1.4 | S1 | ux §2.4, §2.5, §2.10, §4, §11; data-model §4 | **Expediente numbering** `C-26-0134` (per species, zero-padded, immutable, auto-only). PO: suggested `YYYY-n` (`2026-17`), editable, manual numbers allowed (letters OK), sanitized, unique case-insensitively, editable later, not reused after deletion. Plan §2 still points at the round-1 `00001` answer, which round 2 superseded. | New field UX with a uniqueness check (flows-v1 §4.3). Server: `fileNumberNorm` unique (soft-deleted rows included), and the counter skips numbers already taken by hand. |
| 1.5 | S1 | ux §2.10 "10 s window", §3.3 "10 s Deshacer" | **Undo is time-boxed.** PO: every registration is fully undoable. A cancelled entry can be restored at any time, and a patient registered by mistake can be deleted (soft delete, only while it has no visits). | «Deshacer» stays on S4 until the next arrival. «Cancelar turno» is available on any active entry at any time, and the Cancelados list has «Restaurar». «Eliminar paciente registrado por error» is a separate action (flows-v1 §8). |
| 1.6 | S1 | ux §2.9 + Open Q 9 | **Owner vs. responsable modeled backwards.** ux captures only "who brings it" and defers the owner. PO: the owner is set at first registration, and each visit *may* record someone else. | The form captures a **Propietario** block, plus «¿Quién lo trae hoy?» = [El propietario] / [Otra persona]. The term «Responsable» goes away from the UI. |
| 1.7 | S1 | ux §2.9 "Not here: email, dirección, color, birth date, esterilizado" | The new-patient fields are not derived from the paper form's top block, which the PO set as the basis. | Fields as listed in flows-v1 §4.1: required minimum, plus the rest of the top block as optional. |
| 1.8 | S2 | ux §2.8 "at least one motivo required", button "disabled until motivo" | PO: motivo is **optional** at the door. | Chips are optional. The button is always enabled. |
| 1.9 | S2 | ux §3.1 «Vía rápida» lane, segmented control, desktop side-by-side lists | PO: no fast lane, one queue. | Remove the lane, `lane` field and copy. |
| 1.10 | S2 | ux §7 + Open Q 12; plan §2 "light theme forced" | Light theme is forced. PO: follow the system setting, with a toggle. | A three-way «Tema: Sistema / Claro / Oscuro» control, with no flash on load (flows-v1 §11.2). |
| 1.11 | S2 | architecture §"URL paths are English (`/intake`, `/queue`)" + Open Q 14 | Page routes are in English. PO: Spanish URLs. | Pages: `/llegada`, `/llegada/nuevo`, `/cola`, `/pacientes/[id]`. API paths stay English (they're code and never shown to users). |
| 1.12 | S2 | ux §6.1, §6.5 S8, Open Q 15/18; desktop "front desk" split view, 3-column ≥ 1440, `Ctrl+N`, `Ctrl+Shift+A`, `L`, `I`, `T` shortcuts | Designed for a **front-desk computer that doesn't exist**. PO: no computer at reception. The desktop is for reading and writing expedientes. | Cut S8 and the 1440 three-column layout. Keep the keyboard minimal (`/`, ↑↓, Enter, Esc, Alt+↑↓ for reorder). The hand-off is a full-page navigation at every width. Redirect that effort to **tablet** layouts (now a real target). |
| 1.13 | S2 | ux "Deshacer removes … expediente if just created … reuse within the 10 s undo window" (Open Q 5) | Number reuse. PO: a deleted patient's number **is not reused**. | The counter never decrements. Uniqueness includes soft-deleted rows. |
| 1.14 | S3 | ux Open Q 1–3, 7, 8, 12, 13, 15, 18, 20 | Already answered by the PO. | Drop them. flows-v1 lists only the round-3 questions. |
| 1.15 | S3 | data-model "Delete Appointment/MedicalRecord"; "fileNumber immutable" | Contradicts §6 (keep both models; number editable). Out of UX scope, but it will leak into the build if left. | Update data-model.md when v1 is accepted. |

## 2. Risky interactions (new findings)

| # | Sev | Finding | Recommendation |
|---|---|---|---|
| 2.1 | **S1** | **Duplicates are now allowed server-side, so idempotency is the only guard.** On cellular data, a response is often lost after the server committed. The user taps again, and that creates a **second real entry** with a new turn. Before, the one-per-day constraint hid this. | One `clientRequestId` per *intent*. It's generated when S2/S3 opens and reused on every retry and double-tap. It's cleared only on success or explicit cancel. The server returns the original result for a repeated key (24 h window). The button goes disabled on first tap. Add an e2e test: drop the response, retry, expect exactly 1 entry. |
| 2.2 | **S1** | **«Llamar siguiente: Toby» label vs. a moving queue.** With manual reorder, emergencies and 5 s polling, the head can change between render and tap. `SKIP LOCKED` then silently calls someone else, and the student shouts the wrong name. | The button sends `expectedEntryId`. The server calls it only if it's still at the head and waiting. Otherwise it returns 409 with the new head, and the UI asks «La cola cambió. Siguiente ahora: Turno 3 — Misha» → [Llamar a Misha] [Cancelar]. Never auto-substitute. |
| 2.3 | **S1** | **Rows reorder under the thumb.** Polling inserts an emergency or applies someone's move just as the user taps a row or ▲/▼, which leads to wrong-row actions. | Freeze incoming reorders while a pointer is down, a sheet is open, or order mode is active. Show a «Hay cambios en la cola · Ver» pill and apply on tap or when the interaction ends. Every mutation targets an **entry id + version**, never an index. |
| 2.4 | S1 | **Expediente suggestion race.** Two students opening the form at the same time both see `2026-17`. | The client sends `fileNumber: null` when the suggestion is untouched, and the server assigns the next free number at commit. S4 shows the *final* number. Only a **hand-typed** number can hit 409 «Ese número ya existe». |
| 2.5 | S1 | **Search classifier collision.** `2026-1234` is both a year-number expediente *and* an 8-digit SV landline (landlines start with 2). Legacy paper numbers can be anything («1234», «A-12»). ux classifies to one kind. | Run all plausible exact matches: expediente (sanitized) + phone + DUI, plus name if letters are present. Label each row with what matched («Coincide: expediente» / «Coincide: teléfono»). The helper line becomes «Buscando por número» when the query is ambiguous. |
| 2.6 | S1 | **Paper patients will be re-registered with new numbers.** The default suggestion makes it easy to skip the existing paper number. That creates two expedientes for one animal, the exact problem being fixed. | Helper line under the number field: «¿Ya tiene expediente en papel? Escribe ese número.» The hand-off copy must not say «Primera visita» for them (see 3.6). |
| 2.7 | S2 | **iOS will not open the keyboard after the ux §2.10 8 s auto-advance**, because a programmatic focus outside a user gesture is ignored. Auto-advance also hides the turn number while it's being read aloud. | No auto-advance. «Siguiente llegada» focuses the input *inside its tap handler*, which works on iOS. |
| 2.8 | S2 | «Cerrar jornada» as a manual button (data-model §5): one mis-tap marks every waiting person as no-show. | v1: automatic close only (flows-v1 §9.3). No manual button. |
| 2.9 | S2 | Emergency: a motivo chip «Emergencia» *and* a flag means two sources of truth that will disagree. | One control: the «Emergencia» toggle. It sets the flag *and* records motivo `EMERGENCY` on the visit. Remove the chip. (Round 3 Q3 confirms.) |
| 2.10 | S2 | «Posición N» on S4 and in the warning sheet. With manual moves and emergencies, the position is not a promise and invites arguments at the door. | Show and say only the **turn number**. Show position only in the queue itself. |
| 2.11 | S2 | Centered → top search: a hand-rolled FLIP *or* a View Transition can both fight the iOS keyboard resize (visualViewport changes mid-animation). | Use `<ViewTransition name="arrival-search">` with `startTransition` on focus, keep the **same `<input>` node**, ≤ 200 ms, `default="none"` elsewhere, and reduced motion = instant. Test on a real iPhone with the keyboard. Fall back to no animation on Safari < 18.2. |
| 2.12 | S3 | View transitions on polling updates would animate other people's changes constantly. | Animate only *your own* reorder (list identity by entry id). Background refreshes use `default="none"`, and changed rows get a 2 s highlight. |

## 3. Gaps and edge cases nobody covered

| # | Sev | Gap | Resolution in flows-v1 |
|---|---|---|---|
| 3.1 | S1 | **Slow-network states aren't specified as states**, only "error" and "offline". On 3G-in-the-sun, the common case is *slow*. | A shared timing ladder for every request: < 300 ms nothing, then skeleton/spinner, > 4 s «La conexión está lenta…», 15 s timeout, then error + «Reintentar». Mutations get «Sin señal — se enviará al reconectar» (§11.1). |
| 3.2 | S1 | Deleting a mistaken patient: what happens to its active queue entry, its number, and its owner (who may be new too)? | Delete = soft-delete the patient + cancel its active entries. The number is retired. A *new* owner with no other pets is soft-deleted too. It's blocked once any `Visit` exists (§8.2). |
| 3.3 | S2 | **Duplicate patients** beyond phone/DUI: the same owner registering «Canela» twice, or a typo'd owner. | A pre-submit check on (owner phone/DUI) + normalized pet name, and on (pet name + owner surname) fuzzy. A non-blocking sheet: «Es la misma» / «Es otra mascota» (§4.4). |
| 3.4 | S2 | **No phone at all** (elderly owners, no DUI on hand). ux's "phone or DUI" rule blocks registration at the door. | Phone required with an explicit «No tiene teléfono» escape (round 3 Q2). |
| 3.5 | S2 | **Approximate age** edge cases: «3 semanas», «12 meses», «unknown». | Number + [años / meses] unit. «Menos de 1 mes» is a checkbox. 12+ months is normalized to years in the display. The derived birth date is flagged *estimada*. Age is optional (§4.2). |
| 3.6 | S2 | «Primera visita» is wrong for paper-era patients registered with a legacy number. | The banner is «Primera visita en el sistema». If the number was typed by hand, add «Tiene historia en papel (expediente 1234)». |
| 3.7 | S2 | Same pet twice in the queue: rows look identical, so staff may call or close the wrong one. | Badge «2.ª vez hoy» plus the motivo/nota on the row. The detail sheet links the other entry. |
| 3.8 | S2 | Entries still `IN_CONSULTATION` at the end of the day are left in limbo. | They're not touched by the auto-close. They show at the top of the next day's Cola under «Atenciones abiertas de días anteriores» (§9.3). |
| 3.9 | S2 | «Reintegrar» after the day closed / a late arrival the next day. | Not possible after close. It's a new arrival. |
| 3.10 | S2 | Android hardware back / iOS swipe-back with a sheet open loses the draft or leaves the page. | Sheets are URL-addressable (`/cola/[entradaId]`), so back closes the sheet. S2/S3 drafts persist in `sessionStorage` and are restored with «Recuperamos lo que estabas escribiendo». |
| 3.11 | S2 | Wait times computed on the device clock are wrong on phones with drifted clocks. | Compute from server time (offset from the snapshot's `serverNow`). |
| 3.12 | S3 | Session expiry mid-registration (auth is out of scope, but the UX must survive it). | The draft persists. After re-login the user returns to `/llegada/nuevo` with the draft restored. |
| 3.13 | S3 | Polling every 5 s on prepaid cellular data. | ETag/304 is in phase 3 (not 4). Polling pauses when hidden. The payload has no PII beyond names. |
| 3.14 | S3 | Gender agreement for «Otro» species / «No se sabe» sex. | Neutral forms by default: «¿Quién trae a Canela?», «Canela: turno 14». |
| 3.15 | S3 | Species list: ux lists Ave/Roedor, but the meeting asked not to enumerate exotics, and the PO said base list + «Otro». | Canino · Felino · Conejo · Otro (especifique). |
| 3.16 | S3 | Reordering a11y: screen-reader users get no feedback on the new position. | Live region: «Canela subió a la posición 3». Buttons labelled «Subir a Canela, turno 5». |

## 4. Friction at the door (the 30-second budget)

Target: **existing patient in ≤ 3 taps after typing**: row → (optional chips) → «Agregar a la cola».
**New patient in ≤ 60 s**. Removals relative to ux.md:

- Triage choice removed (−1 decision per arrival).
- Motivo optional (−1 required tap).
- Lane logic removed.
- Position removed from what is said aloud.
- No dialogs for reversible actions: undo is persistent, so confirmations exist only for «Eliminar paciente».
- Owner = «Quién lo trae hoy» by default (one pre-selected radio, no typing).
- The number field is pre-filled, and ignoring it is the fast path.
- Kept: one search field, no "search by" pickers, the sticky «Registrar nuevo», the same-name hint, «+ Otra mascota de…».

Friction still added by §6, and accepted: the owner block (≥ 3 fields) on new patients. Mitigation: prefill
from the search text, dedupe-on-blur «Usar a María López» locks the block in one tap, and the optional fields
sit collapsed under «Más datos del paciente (opcional)».

## 5. Internal contradictions in the plan set (docs hygiene)

- plan §1 still describes triage, the 6-field form and "a short undo window". It needs rewriting to match §6.
- plan §2 "Expediente number" says "Superseded by §6" but restates the **round-1** `00001` rule. Round 2 wins (`2026-17`).
- plan §2 "Responsive" says "light theme forced"; §6 says toggle.
- plan says «Atender siguiente»; ux says «Llamar siguiente». Use **«Llamar siguiente»** (it maps to `CALLED`).
- Status label: ux «Retirado/REMOVED» vs plan `CANCELLED`. Use `CANCELLED` → «Cancelado».
- ux addresses the user with *tú* in most copy but uses «Dígale» (usted) on S4. Use *tú* throughout.
- ux §11 per-module `copy.es.ts` vs plan `src/i18n/es/*`. The plan wins.
