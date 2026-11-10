# Flows v1 — «Registrar llegada» + «Cola» (implementation spec)

Status: v1, 2026-11-10. Supersedes [`ux.md`](./ux.md) wherever they differ. Anything not restated here
(search input attributes, result-row anatomy, the same-name hint, a11y basics, touch-size table) is
**unchanged from ux.md** and referenced by section. The rationale for each change is in
[`review-ux.md`](./review-ux.md). Doc in English; every «…» and wireframe string is literal es-SV UI copy,
addressing the user with *tú*. Binding PO constraints: phone baseline, tablets are real, desktop is for
expedientes, cellular data only, theme follows the system with a toggle, Spanish URLs.

## 0. Delta vs. ux.md (read this first)

| Removed | Added / changed |
|---|---|
| Triage (Verde/Amarillo/Rojo) everywhere, tiered sort, `$triage-*` tokens, `T` shortcut | «Emergencia» toggle → pins to top. Arrival order plus manual Subir / Bajar / Pasar al frente (§7.2–7.3) |
| «Vía rápida» lane | One queue |
| `C-26-0134` numbering | Suggested `2026-17`, editable, uniqueness check (§4.3) |
| "No add anyway" duplicate block | Warn, then «Agregar otra vez» (§6) |
| 10 s undo; 8 s auto-advance | Persistent undo, cancel anytime, restore, delete patient by mistake (§8). No auto-advance |
| Responsable-only form, 6 fields | Propietario + «¿Quién lo trae hoy?», fields from the paper top block (§4.1) |
| Motivo required | Motivo optional |
| Forced light theme | Sistema / Claro / Oscuro (§11.2) |
| Desktop front-desk split view (S8), 1440 three-column, most shortcuts | Tablet two-pane layouts. Desktop = wider tablet + a few keys. Hand-off is full-page (§12) |
| «Posición N» said at the door | Only the turn number is said. Position lives in the Cola |
| Copy keys: `triage.*`, `lanes.*`, `fastLane`, `position`, `paneTabs`, `deceased`; «Responsable»; `REMOVED/Retirado`; «Dígale» | Catalog in `src/i18n/es/*` (plan wins over ux §11): «Propietario» (owner), «trae: …» / «¿Quién lo trae hoy?» (per visit), `CANCELLED/Cancelado`, «Dile». Gendered strings are functions of sex with a neutral fallback |

## 1. Screens and routes

Page routes are Spanish. API paths stay English (code). **No PII in any URL**: search text never goes in
the query string. Sheets are URL-addressable, so the Android back button / iOS swipe-back closes the sheet
instead of leaving the flow (intercepting routes render them over the parent; a hard load renders them full-page).

| # | Screen | Route | Phone | Tablet ≥ 768 | Desktop ≥ 1024 (fine pointer) |
|---|---|---|---|---|---|
| S1 | Llegada — search | `/llegada` | full screen, centered → top | search column + attach pane | same as tablet, max 1200 px |
| S2 | Agregar a la cola (existing patient) | `/llegada/paciente/[pacienteId]` | bottom sheet 90% | right pane | right pane |
| S3 | Nuevo paciente | `/llegada/nuevo` | full-screen page | 2-column form, 720 px | 2-column form, 880 px |
| S4 | Turno asignado | `/llegada/turno/[entradaId]` | full sheet | dialog 480 px | dialog 480 px |
| S5 | Cola de hoy | `/cola` (`?ver=en-atencion\|no-se-presentaron\|atendidos\|cancelados`) | card list | list + detail pane | list + detail pane |
| S6 | Detalle de turno | `/cola/[entradaId]` | bottom sheet | right pane | right pane |
| — | Expediente (hand-off target, out of scope) | `/pacientes/[pacienteId]?visita=[visitaId]` | full page | full page | full page |

S4 has a URL so that after a lost response or a reload the user lands on the confirmation, not a re-register. Chrome: phone has a bottom tab bar «Llegada · Cola (n)» (n = waiting); ≥ 768 has a top bar
with the same tabs plus «⋯» (Tema, Cerrar sesión).

## 2. S1 — Llegada (search)

Behavior is unchanged from ux §2.1–2.5 except for the items below.

- **Centered → top transition.** Wrap the search block in `<ViewTransition name="arrival-search">` and switch
  `.arrival-search--active` inside `startTransition` on focus. Keep the **same `<input>` node**, so iOS keeps
  the keyboard. Duration ≤ 200 ms, `default="none"` on everything else, reduced motion = instant. Browsers
  without View Transitions swap instantly. Phone and tablet only; desktop starts in the top position, focused.
- **Query classification is multi-match.** Every query runs an exact sanitized expediente match, plus phone
  (8 digits) and DUI (9 digits) when the digits fit, plus the name search when letters are present. `2026-1234`
  matches expediente *and* landline. Each row shows «Coincide: expediente / teléfono / DUI / propietario /
  lo trajo antes». Helper line: «Buscando por nombre», or «Buscando por número» when the query is digits only.
- **Row line 2** = propietario (masked phone `····-5512`). If the hit came from a past brought-by person:
  «Lo trajo antes: José Martínez». DUI is shown only as `········-4` and only when it matched.
- Row badges: «En la cola · Turno 6» / «No se presentó · Turno 6» / «Atendido hoy». Text, never color-only.
- «+ Otra mascota de María López» (ux §2.5) opens S3 with the owner pre-linked.
- **«Siguiente llegada»** from S4 navigates to `/llegada` and focuses the input inside that tap handler.
  This works on iOS; there is no timer.

### States
| State | Trigger | UI | Copy |
|---|---|---|---|
| Idle | load | centered field; recent list (last 3 *I* registered today) | «Registrar llegada» · «Busca primero, así evitamos duplicar pacientes.» · placeholder «Mascota, propietario, DUI, teléfono o nº de expediente» |
| Too short | < 2 letters and no digit | hint | «Escribe al menos 2 letras» |
| Loading | debounce 250 ms | < 300 ms nothing. Then 3 skeleton rows (first query) or the previous results dimmed + 2 px bar (refining) | sr: «Buscando…» |
| Slow | > 4 s | keep the skeleton, add a line | «La conexión está lenta. Seguimos buscando…» |
| Results | 200 | rows ≤ 15 + «Mostrar más». Same-name hint (ux §2.5) | «5 resultados» |
| No results | 200, empty | the query echoed back + primary button | «No encontramos “Canela Pérez”.» · «Prueba con el teléfono del propietario o el nº de expediente.» · [Registrar nuevo paciente] |
| Error | 5xx / timeout 15 s | inline, query kept | «No pudimos buscar. Revisa la señal e intenta de nuevo.» · [Reintentar] |
| Offline | `offline` event or network error | amber banner; field disabled | «Sin conexión. Para buscar necesitas señal; vuelve a intentarlo en un momento.» |

«Registrar nuevo» stays sticky above the keyboard in every non-idle state (ux §2.3).

## 3. S2 — Agregar a la cola (existing patient)

```
┌──────────────────────────────┐
│ ▔▔▔                          │
│ 🐕 Canela ♀ · 2026-4         │
│ María López H. · ⚠ Alergias  │
│ ⓘ Canela ya está en la cola… │  banner only if §6 applies
│ ¿Quién la trae hoy?          │
│ (●) María López H. (propiet.)│
│ ( ) José Martínez            │  people who brought it before
│ ( ) Otra persona             │  → Nombres *, Apellidos, Teléfono
│ [ ⚠ Emergencia        ( ○) ] │  switch, 56 px row
│ Motivo (opcional)            │
│ [Consulta][Vacunas]          │
│ [Antiparasitario][Prequirúrg.]│
│ [Control][Cirugía]           │
│ Nota (opcional)  [_________] │
├──────────────────────────────┤
│ [    Agregar a la cola     ] │  «Agregar otra vez» if warned
└──────────────────────────────┘
```

- «¿Quién la/lo trae hoy?» follows the pet's sex; neutral «¿Quién trae a Canela?» when unknown or «Otro». The default is the
  owner. «Otra persona» is saved on the entry (`broughtById`) and linked to the patient as a past bringer, so it shows in the
  expediente and is searchable later. Validation: «Escribe el nombre de quien la trae».
- **Emergencia** is a switch, not a motivo chip. ON → «Irá al inicio de la cola.» It also records motivo `EMERGENCY`
  on the visit.
- Motivo chips are multi-select, optional, ordered by frequency: Consulta · Vacunas · Antiparasitario ·
  Prequirúrgica · Control · Cirugía. (Eutanasia and others go in the Nota.)
- Submit: «Agregar a la cola» → «Agregando…» (disabled) → S4. The button is **always enabled**, because nothing
  in the sheet is required except «Otra persona» when chosen.
- Idempotency: one `clientRequestId` is created when the sheet opens and reused on every retry and double-tap
  (§11.1).
- Errors keep the sheet and its data: «No se pudo agregar. Revisa la señal.» [Reintentar].

## 4. S3 — Nuevo paciente

Derived from the paper top block («Datos del paciente»), plus «¿Quién lo trae hoy?» and approximate age.
The visible order follows the conversation at the door. The draft is kept in `sessionStorage` and restored
with «Recuperamos lo que estabas escribiendo» (ux §7). Validation runs on blur and submit, never while
typing. On a failed submit the form scrolls to and focuses the first error, and a summary at the top says
«Faltan 2 datos».

### 4.1 Fields
| Block | Field (UI label) | Req. | Input | Validation copy |
|---|---|---|---|---|
| Expediente | «Nº de expediente» | ✅ (prefilled) | text, see §4.3 | see §4.3 |
| Mascota | «Nombre» | ✅ | text, `autocapitalize=words`, prefilled from the query if it was text, max 60 | «Escribe el nombre de la mascota» |
| | «Especie» | ✅ | radio chips: Canino · Felino · Ave · Conejo · Otro (especifique) | «Elige la especie» |
| | «¿Cuál?» (only if Otro) | ✅ | text, max 40 | «Escribe la especie» |
| | «Sexo» | ✅ | Macho · Hembra · No se sabe | «Elige el sexo» |
| | «Edad» | — | §4.2 | — |
| | «Raza» | — | text + per-species datalist | — |
| | *«Más datos del paciente (opcional)»*, collapsed on phone, open ≥ 768 | | | |
| | «Color» | — | text | — |
| | «Estado reproductivo» | — | Entero · Esterilizado · No se sabe | — |
| | «Temperamento» | — | text, placeholder «Ej.: nervioso, muerde» | — |
| Propietario | «Teléfono celular» | ✅ unless «No tiene teléfono» | `type=tel`, mask `####-####`, accepts +503 | «Debe tener 8 dígitos» |
| | ☐ «No tiene teléfono» | — | checkbox; hides the phone | — |
| | «Nombres» | ✅ | text | «Escribe el nombre del propietario» |
| | «Apellidos» | ✅ | text | «Escribe al menos un apellido» |
| | «DUI» | — | `inputmode=numeric`, mask `########-#` | wrong check digit: «El DUI no es válido. Revisa los números.» |
| | *«Más datos del propietario (opcional)»*, collapsed | | | |
| | «Correo electrónico» | — | `type=email` | «Revisa el correo» |
| | «Dirección» | — | text | — |
| Hoy | «¿Quién lo trae hoy?» | ✅ (default El propietario) | [El propietario] [Otra persona] → Nombres *, Apellidos, Teléfono | «Escribe el nombre de quien lo trae» |
| | «Emergencia» switch, Motivo chips, «Nota» | — | as in S2 | — |

Phone prefill and the «¿“López” es el propietario? Mover» chip are as in ux §2.9. Owner names stack
vertically below 480 px.

### 4.2 Edad (approximate-age input)
- Segmented [Edad aproximada ●][Fecha de nacimiento]. Aproximada = `[ 2 ] [años ●][meses ○]` + ☐ «Menos de 1 mes».
- `inputmode=numeric`, 0–30 for años, 0–23 for meses. Out of range: «Revisa la edad».
- The server stores `birthDate` = today − n units (day 1 of that month), with `birthDateEstimated = true`.
  «Menos de 1 mes» = today − 15 days, also estimated.
- Fecha de nacimiento: native `type=date`, not in the future: «La fecha no puede ser futura».
- Display everywhere: estimated «~2 años», exact «2 años» (months below 1 year: «~8 meses»).

### 4.3 Nº de expediente
```
Nº de expediente *
[ 2026-17                 ]  Sugerido          ← chip; disappears when edited
¿Ya tiene expediente en papel? Escribe ese número.
```

| State | When | UI / copy |
|---|---|---|
| Suggested | form opens (`GET /api/patients/next-file-number`) | value `2026-17`, chip «Sugerido». While loading, the field shows «Calculando…» and the rest of the form is usable |
| Suggestion unavailable | offline / error | empty field, «Se asignará automáticamente al guardar.» Valid as-is |
| Edited | user types | sanitize on blur (trim, collapse spaces, uppercase); show the sanitized value. Link «Usar sugerido (2026-17)» |
| Checking | 400 ms after typing stops, ≥ 1 char | inline spinner, «Verificando…» |
| Available | 200 `{available:true}` | «✓ Disponible» |
| Taken | 200 `{available:false, patient}` | error: «El nº 2026-17 ya es de Canela (María López). Usa otro número o busca a ese paciente.» · [Ver paciente] (opens S2 for it, discards the draft after a confirm) |
| Retired | number belonged to a deleted patient | «Ese número fue de un paciente eliminado y no se puede reutilizar.» |
| Empty | cleared | «Escribe un número o usa el sugerido.» · [Usar 2026-17] |
| Too long | > 20 chars | «Máximo 20 caracteres» |
| Check failed | network | «No pudimos verificar el número; se revisará al guardar.» (does not block) |

Rules. Uniqueness compares the sanitized, case-folded value and includes soft-deleted patients. The form sends
`fileNumber: null` when the suggestion is untouched; the server then assigns the next free `YYYY-n` (clinic
timezone year) inside the transaction and skips numbers already typed by hand. So **only a hand-typed number can
conflict on submit**: 409 → the field shows *Taken* and gets focus. S4 always shows the final number. Numbers are
editable later from the expediente (out of scope).

### 4.4 Duplicate patients
1. **Phone or DUI on blur** (existing owner): an info card under the field.
   «Este teléfono ya es de María López H. — mascotas: Canela (2026-4), Max (2025-31).»
   [Usar a María López] → the owner block collapses into a card «Propietario: María López H. · [Cambiar]».
   [Es Canela → agregar a la cola] → goes to S2 for that patient. The draft is discarded after the confirm
   «¿Descartar el registro nuevo?».
2. **On submit**, the server re-checks. If it finds the same owner plus the same normalized pet name and
   species, *or* a fuzzy match (pet name + owner surname, no phone/DUI match), it returns `possibleDuplicates[]`
   (≤ 3) and does not save. The sheet says «¿Es alguno de estos?» and lists the matching rows (S1 anatomy).
   Actions: [Es este → agregar a la cola] per row · [No, es otra mascota · Guardar] (resubmits with
   `confirmNotDuplicate`). This check never blocks.
3. Two devices creating the same owner at once: the DUI is unique in the DB. The loser gets case 1's card with
   «Lo acaban de registrar desde otro teléfono.»

Submit: «Guardar y agregar a la cola» → «Guardando…». One transaction creates or links the owner, the patient,
the number, the brought-by person and the queue entry.

## 5. S4 — Turno asignado

```
┌──────────────────────────────┐
│             ✓                │
│   Canela está en la cola     │
│            TURNO             │
│             14               │  96 px, monospaced
│  Dile a la persona: turno 14 │
│  Expediente 2026-17 (nuevo)  │  new patients only
│  ⚠ Emergencia: va al inicio  │  only if flagged
│ [     Siguiente llegada    ] │
│         Deshacer             │  available until you leave this screen
└──────────────────────────────┘
```

- No position, no auto-advance. Live region: «Canela agregada. Turno 14.»
- «Deshacer» on an existing patient cancels the entry immediately. The screen says «Turno 14 cancelado» ·
  [Restaurar].
- «Deshacer» on a new patient opens a choice: «¿Qué quieres deshacer?» → [Solo quitar de la cola] /
  [Quitar y eliminar el paciente (registro por error)] (§8.2 rules) / [Volver].
- Pending (offline at submit, §11.1): «Pendiente de enviar» replaces the number, with
  «El turno se asigna al recuperar la señal.» · [Cancelar envío].

## 6. Duplicate queue entry

The warning shows when the tapped patient has an entry **today**. It's driven by the result row's badge and
re-checked by the server.

| Today's entry | S2 banner | Primary | Secondary |
|---|---|---|---|
| WAITING / CALLED / IN_CONSULTATION | «Canela ya está en la cola» · «Turno 6 · desde 8:12 · la agregó Ana R.» | «Agregar otra vez» | «Ver turno 6» |
| NO_SHOW | «Canela no se presentó cuando la llamaron (turno 6).» | «Reintegrar turno 6» (keeps its place, §9.2) | «Agregar como nueva llegada» |
| DONE | info only: «Ya fue atendida hoy (turno 6, 9:40).» | «Agregar a la cola» | — |
| CANCELLED | info: «Su turno 6 de hoy fue cancelado.» | «Agregar a la cola» | «Restaurar turno 6» |

Race: if another device enqueued the pet after this user's search, the server answers
`409 DUPLICATE_ACTIVE` unless `allowDuplicate=true`. The sheet then shows the banner in place and swaps the
button to «Agregar otra vez». It's one more tap and no data is lost. In the queue, the second entry gets the
badge «2.ª vez hoy», and S6 links the other entry.

## 7. S5 — Cola de hoy

### 7.1 Layout and rows
Header: «Cola de hoy · lun 10 nov» · «12 en espera · 3 en atención · 21 atendidos» · «Actualizado hace 4 s».
The view switcher is a chip row: [En espera 12] [En atención 3] [No se presentaron 2] [Atendidos 21] [Cancelados 1].
The default is En espera, which includes «Llamado» rows.

Row: **turno** (22 px mono) · species icon · name · sex · badges · wait time («41 min», «1 h 10 min», from
`serverNow`). Line 2: motivos · «trae: María López». Line 3: the nota in quotes. Badges: «⚠ Emergencia»,
«Llamado por Ana R.», «Primera vez», «2.ª vez hoy», «⚠ Alergias». Group headers: «Emergencias (2)» and
«En espera (10)». Emergency uses `$danger` plus an icon plus the word in both themes, not color alone.

### 7.2 Order model
- Each entry has `sortKey`, `isEmergency` (storage/concurrency mechanics: **tech-v1.md wins** — integer key + per-day lock). On enqueue, `sortKey` = after the last
  entry, so it lands in arrival order.
- Display: `isEmergency DESC, sortKey ASC`, over WAITING + CALLED. Emergencies are therefore a group at the top,
  in their own `sortKey` order.
- **Marcar emergencia** moves the entry into the top group. **Quitar emergencia** drops it back to its
  original arrival-order place, because `sortKey` was never changed by the flag.
- **Subir / Bajar** swap with the visible neighbor in the same group: a new key between the neighbors, one row
  write. Disabled at the group edges, so you can't cross the emergency boundary without the flag.
- **Pasar al frente** = before the first entry of its group.
- Every move is a CAS on `version`. On 409: «Alguien más cambió la cola. La actualizamos.» Re-fetch, no retry.
- Each move writes history «Subida por Ana R., 9:40», shown in S6. Any authenticated user can do it (`can()`
  seam for later roles).

### 7.3 Reordering by device
| Device | Interaction |
|---|---|
| Phone | **«Ordenar»** text button in the header enters order mode. Every waiting row shows **▲ ▼** buttons (48×48, right edge). Tapping the row body does nothing in this mode. The sticky bar becomes [Listo]. Single moves are also in S6: [Subir] [Bajar] [Pasar al frente]. **No drag, no long-press, no swipe.** |
| Tablet (coarse, ≥ 768) | Same order mode. In the two-pane layout the selected row's pane keeps [Subir] [Bajar] [Pasar al frente] and the selection stays on the moved row, so repeated taps keep moving the same entry. |
| Desktop (fine pointer) | The ▲ ▼ buttons appear on row hover/focus without needing the mode. `Alt+↑ / Alt+↓` on the focused row, `Alt+Inicio` = Pasar al frente. No drag in v1. |

Moves are optimistic. The list animates with list-identity View Transitions keyed by entry id, for *own*
moves only. Moves on the same entry are serialized. On failure: roll back to the server order, with the toast
«No se pudo mover. Intenta de nuevo.». a11y: buttons are labelled «Subir a Canela, turno 5», and a live
region says «Canela ahora en la posición 3».

**Stability rule:** incoming poll data that changes order is **held** while a pointer is down, a sheet or
pane action is in progress, or order mode is on. A pill «Hay cambios en la cola · Ver» applies it. Background
updates never animate; changed rows get a 2 s highlight.

### 7.4 Calling
- The sticky bottom bar (phone) or the top of the list (≥ 768): **«Llamar siguiente: Turno 12 · Toby»**. The next
  entry is the first WAITING one that isn't CALLED. Empty: «No hay pacientes en espera» (disabled).
- The tap sends `expectedEntryId`. If it's still the head and WAITING → `CALLED` by me, and the calling sheet
  opens. Otherwise 409 → «La cola cambió. Siguiente ahora: Turno 3 · Misha» → [Llamar a Misha] [Cancelar].
  Never auto-substitute.
- Calling sheet: «Llamando» · «Turno 12 — Toby» (32 px) · «trae: Luis Pérez · ⚠ Emergencia» →
  [Iniciar atención] (primary) · [No responde] · [Devolver a la cola] (back to WAITING, same place).
- A CALLED row stays in place with the badge «Llamado por Ana R.»; others can still open it.

### 7.5 S6 — Detalle de turno
Header: turno · pet · expediente · owner + masked phone · brought-by · motivos · nota · «Registrada 8:05 por Ana R.» ·
move history. Actions depend on status. Destructive actions sit last, separated by a divider.

| Status | Actions |
|---|---|
| WAITING / CALLED | [Iniciar atención] · [Ver expediente] · [Subir] [Bajar] [Pasar al frente] · [Marcar emergencia / Quitar emergencia] · [Editar motivo y nota] · [No se presentó] · — · [Cancelar turno] · [Eliminar paciente (registro por error)]¹ |
| IN_CONSULTATION | [Continuar atención] · [Marcar como atendido] · [Devolver a la cola] |
| NO_SHOW | [Reintegrar] · [Ver expediente] |
| CANCELLED | [Restaurar] |
| DONE | [Ver expediente] |

¹ Only when the patient has no visits (§8.2).

Conflicts (the CAS lost) refresh the sheet in place with a reason: «Misha ya está en atención con Br. Gómez.»
· [Ver expediente].

### 7.6 Cola states
| State | UI / copy |
|---|---|
| First load | SSR-prefetched snapshot. If it fails: 5 skeleton rows → after 4 s «La conexión está lenta…» → 15 s «No pudimos cargar la cola.» [Reintentar] |
| Polling | Every 5 s while visible, with ETag/304. Paused when hidden. Refetch on focus/reconnect. «Actualizado hace 4 s»; > 30 s goes amber: «Sin actualizar desde 9:41» + [Actualizar] |
| Offline | Banner «Sin conexión. La cola puede no estar al día (9:41).» State-changing actions are disabled with the reason «Necesitas señal para cambiar la cola.» Reading still works |
| Empty day | «Aún no hay nadie en la cola.» [Registrar llegada] |
| All done | «No hay pacientes en espera. 21 atendidos hoy.» |
| Empty filter | «No hay turnos cancelados hoy.» (per filter) |
| Leftover consultations | Top section «Atenciones abiertas de días anteriores (1)», shown only if any exist (§9.3) |

## 8. Undo, cancel, delete by mistake

Reversible actions never ask for confirmation. They act, then offer «Deshacer» in a toast that stays until
dismissed or replaced (not timed). Only the irreversible-feeling action, «Eliminar paciente», asks for
confirmation.

### 8.1 Queue entry
- **Cancelar turno** (any active status except IN_CONSULTATION, any time today): optional reason chips
  «Registro por error» · «Se retiró» · «Duplicado». Toast: «Turno 14 cancelado.» [Deshacer].
- **Restaurar** (from Cancelados, S6, or the S1 warning): back to WAITING at its **original `sortKey`** and
  emergency flag. Toast: «Turno 14 restaurado.»
- A cancelled entry keeps its turn number. Numbers are never reused.

### 8.2 Patient registered by mistake
- Available from S4 «Deshacer» (new patient) and from S6, **only while the patient has no `Visit`**. Otherwise
  the action is hidden; S6 shows nothing.
- Confirm dialog: «¿Eliminar a Canela (2026-17)?» · «Se cancelarán sus turnos de hoy. El número 2026-17 no se
  volverá a usar.» If the owner was created in the same registration and has no other pets: «También se
  eliminará a María López H.» → [Eliminar] (danger) · [Volver].
- Effect: soft delete of the patient (and that owner), active entries → CANCELLED («Paciente eliminado»), number
  retired. Toast: «Canela eliminada.» [Deshacer] (restores everything, this session). Later restoration is an
  admin task, out of scope.

## 9. No-show, reintegrar, end of day

### 9.1 No-show
«No responde» (calling sheet) or «No se presentó» (S6) → NO_SHOW immediately, no retries. Toast:
«Turno 12: no se presentó.» [Deshacer]. The entry moves to the «No se presentaron» view.

### 9.2 Reintegrar
From that view, S6, or the S1 warning (§6) → WAITING at its **original place** (`sortKey` and emergency flag
unchanged). That usually means near the top, since it was being called. Toast: «Turno 12 reintegrado.»
History: «Reintegrado por Ana R., 10:05». Only possible on the same clinic day.

### 9.3 End of day
- **Automatic only, no manual button.** No cron (per tech-v1.md): a lazy sweep runs on the first read/write
  of the next ClinicDay. It moves WAITING/CALLED → NO_SHOW with reason «Cierre automático».
- IN_CONSULTATION entries are left alone, because their Visit drafts are real work. They show in the next day's
  Cola under «Atenciones abiertas de días anteriores» with [Continuar atención] / [Marcar como atendido].
- After the close, the old day can't be reintegrated. Someone coming back is a new arrival.

## 10. Hand-off into the expediente

«Iniciar atención» → `POST /api/queue/entries/:id/start` (CAS) → IN_CONSULTATION + minimal `Visit` →
response `handoffHref` → `router.push('/pacientes/[id]?visita=[visitaId]')` at every width. The button shows
«Abriendo expediente…»; if this takes > 4 s, the slow line appears. On failure the user stays on the Cola with
the error and [Reintentar] (idempotent).

| Case | Banner on the expediente (spec owned by the consultation team; copy owned here) |
|---|---|
| Existing patient with visits | «Atendiendo: turno 5 · Consulta · la trajo María López H.» · the new visit is a draft prefilled with motivos, nota, brought-by, emergency |
| No visits, auto number | «Primera visita — completa los datos del paciente cuando puedas.» Patient-data section first, nothing required |
| No visits, hand-typed number | «Primera visita en el sistema. Tiene historia en papel (expediente 1234).» |
| Preview via «Ver expediente» (`/pacientes/[id]` without `visita`) | «Vista previa: no has iniciado la atención.» · [Iniciar atención] when the entry is WAITING/CALLED |

Back from the expediente → `/cola`, row in «En atención». Placeholders («Anotar sin buscar», phase 4) need to be
identified before the hand-off, as in ux §2.11/§4.

## 11. Cross-cutting

### 11.1 Network (cellular-first)
- **Timing ladder** for every request: 0–300 ms nothing → skeleton or button spinner → 4 s «La conexión está
  lenta. Seguimos intentando…» → 15 s abort → error state with [Reintentar]. GET retries automatically twice
  with backoff (1 s, 3 s). Mutations never retry automatically except replays from the outbox.
- **Idempotency.** Enqueue, register, start, call and move each carry a `clientRequestId` per *intent*, reused
  on every retry. The server returns the stored result for a repeated key (24 h). Buttons disable on the
  first tap.
- **Offline.** Register and enqueue can wait in the TanStack paused-mutation queue (S4 «Pendiente de enviar»,
  [Cancelar envío]). Queue mutations (call, start, move, no-show, cancel) are **not queued**: they depend on
  live state, so they're disabled offline. Banner «Sin conexión» on every screen, «Conexión recuperada» for 3 s
  when it comes back.
- Wait times use `serverNow` from each snapshot. Payloads carry no photos, and search returns ≤ 15 rows.

- **Concurrency** as in ux §5, except: duplicates warned not blocked (§6), «Llamar siguiente» uses
  `expectedEntryId` (§7.4), moves use CAS + re-fetch (§7.2), numbers are server-assigned (§4.3).

### 11.2 Theme
«Tema: Sistema · Claro · Oscuro» in the «⋯» menu (phone: header overflow; ≥ 768: top bar). It's stored in the
cookie `tema` and applied as `<html data-theme>` from the root layout, so there's no flash. «Sistema» = no
attribute, CSS uses `prefers-color-scheme`. All colors are tokens in `_variables.scss` with light/dark pairs:
text ≥ 7:1 in light (sunlight), ≥ 4.5:1 everywhere, and `$danger` / `$warning` / `$highlight` tested in both.

### 11.3 Accessibility
As in ux §8, minus triage. Plus the reorder labels and live region (§7.3), «Ordenar» mode announced
(«Modo ordenar activado»), `<html lang="es-SV">`, and `aria-busy` on the regions that are loading.

## 12. Responsive layout

Breakpoints (min-width, plan §2): base · 480 · 768 · 1024 · 1440 (1440 only caps width at 1200 px; no
third column). **Width decides layout; pointer decides density.** Tablets keep 48 px targets at any width.

| | Phone (base–767) | Tablet (768–1023 portrait, ≥ 1024 coarse landscape) | Desktop (≥ 1024 fine pointer) |
|---|---|---|---|
| Chrome | bottom tabs, hidden while the keyboard is open | top bar | top bar |
| S1 + S2 | full-screen search; S2 bottom sheet | ≥ 1024: results 55% + S2 pane 45%. 768–1023: S2 as a 560 px dialog | like tablet landscape; `/` focuses, ↑↓ + Enter pick, Esc clears |
| S3 | one column, sticky submit | 2 columns (Mascota \| Propietario), Expediente + Hoy span both | same, max 880 px, Ctrl/⌘+Enter submits |
| S4 | full sheet | 480 px dialog | 480 px dialog |
| S5 + S6 | list; S6 bottom sheet; sticky «Llamar siguiente» | list 55% + S6 pane 45% (≥ 768) | same, 48 px rows, hover ▲▼ |
| Hand-off | full page | full page | full page |

### Wireframes
**Llegada — phone (searching) · tablet/desktop (row selected)**
```
┌───────────────────────┐   ┌──────────────────────────────────────────────────────────┐
│[🔍 canela  ⊗]Cancelar │   │ Llegada  Cola (12)                                    ⋯  │
│Buscando por nombre · 5│   │ [🔍 canela                            ⊗]                 │
│ⓘ Hay 5 “Canela”. Pre- │   │ Buscando por nombre · 5   ┌─────────────────────────────┐│
│ gunta el apellido…    │   │ ⓘ Hay 5 “Canela”…          │ 🐕 Canela ♀ · 2026-4        ││
│🐕 Canela ♀     2026-4›│   │▶🐕 Canela ♀       2026-4   │ María López H. · ⚠ Alergias ││
│María López ·····5512  │   │  María López · ····5512   │ ¿Quién la trae hoy?         ││
│Mestiza · café · ~4 a  │   │ 🐕 Canela ♀ [En la cola T6]│ (●) María López (propiet.)  ││
│🐕 Canela ♀[En cola T6]│   │  Rosa Alvarado · ····0921 │ ( ) Otra persona            ││
│Rosa Alvarado ·····0921│   │ 🐈 Canela ♀      2025-88  │ [⚠ Emergencia        (○)]  ││
│🐈 Canela ♀    2025-88›│   │  Ana Ramírez · ····7788   │ Motivo [Consulta][Vacunas]… ││
│Ana Ramírez ·····7788  │   │ … 2 más                    │ Nota [___________________]  ││
│[ + Registrar nuevo  ] │   │ [+ Registrar nuevo]        │ [   Agregar a la cola    ]  ││
│(teclado)              │   │                            └─────────────────────────────┘│
└───────────────────────┘   └──────────────────────────────────────────────────────────┘
```

**Nuevo paciente — phone · tablet/desktop**
```
┌───────────────────────┐   ┌──────────────────────────────────────────────────────────┐
│← Nuevo paciente       │   │ ← Nuevo paciente                                         │
│Nº de expediente *     │   │ Nº de expediente * [2026-17      ] Sugerido              │
│[2026-17   ] Sugerido  │   │ ¿Ya tiene expediente en papel? Escribe ese número.       │
│¿Ya tiene exp. en papel│   │ ┌─ Mascota ─────────────────┐ ┌─ Propietario ──────────┐ │
│── Mascota ──          │   │ │ Nombre * [Canela        ] │ │ Teléfono celular *     │ │
│Nombre * [Canela     ] │   │ │ Especie * [Canino][Felino]│ │ [7012-5512] ☐ No tiene │ │
│Especie * [Canino]     │   │ │      [Conejo][Otro]       │ │ ⓘ Ya es de María López │ │
│[Felino][Conejo][Otro] │   │ │ Sexo * [Macho][Hembra][?] │ │   [Usar a María López] │ │
│Sexo * [M][H][No sé]   │   │ │ Edad [2][años●][meses○]   │ │ Nombres * [          ] │ │
│Edad [2][años][meses]  │   │ │ Raza [          ]         │ │ Apellidos *[         ] │ │
│Raza · + Más datos     │   │ │ + Color · Estado · Temp.  │ │ DUI · + Correo · Dir.  │ │
│── Propietario ──      │   │ └───────────────────────────┘ └────────────────────────┘ │
│Teléfono * ☐ No tiene  │   │ ┌─ Hoy ─────────────────────────────────────────────────┐│
│Nombres * · Apellidos *│   │ │ ¿Quién lo trae hoy? [El propietario●][Otra persona○]  ││
│DUI · + Más datos      │   │ │ [⚠ Emergencia (○)]  Motivo [Consulta][Vacunas]…  Nota ││
│── Hoy ── quién · ⚠ · …│   │ └───────────────────────────────────────────────────────┘│
│[Guardar y agregar   ] │   │                  [Cancelar] [Guardar y agregar a la cola]│
└───────────────────────┘   └──────────────────────────────────────────────────────────┘
```

**Cola — phone · tablet/desktop**
```
┌───────────────────────┐   ┌──────────────────────────────────────────────────────────┐
│Cola de hoy · lun 10nov│   │ Llegada  Cola (12)                                    ⋯  │
│12 en espera · 3 en at.│   │ Cola de hoy · 12 en espera · 3 en atención   Act. hace 4 s│
│Act. hace 4 s  Ordenar │   │ [En espera 12][En atención 3][No se pres. 2][Atend. 21]… │
│[En espera][En atención]…│ │ [ Llamar siguiente: Turno 12 · Toby ]          Ordenar   │
│─ ⚠ EMERGENCIAS (1) ── │   │ ─ ⚠ EMERGENCIAS (1) ─────────┐ T05 🐕 Canela ♀ · 2026-4   │
│T12 🐕 Toby ♂    5 min │   │ T12 🐕 Toby ♂  ⚠ Emerg. 5 min│ María López H. · ····5512  │
│ trae: Luis Pérez      │   │ ─ EN ESPERA (11) ────────────│ Consulta · “cojea” · 41 min│
│─ EN ESPERA (11) ───── │   │ T03 🐈 Misha ♀       48 min  │ Registrada 8:05 por Ana R. │
│T03 🐈 Misha ♀  48 min │   │▶T05 🐕 Canela ♀      41 min  │ [   Iniciar atención    ]  │
│ Consulta · Ana Ramírez│   │ T07 🐕 Max ♂ Primera vez 35m │ [Ver expediente]           │
│T05 🐕 Canela ♀ 41 min │   │ T09 🐕 Canela ♀ 2.ª vez 12m  │ [Subir][Bajar][Al frente]  │
│ Consulta · María López│   │                              │ [Marcar emergencia]        │
│T07 🐕 Max ♂ Primera v.│   │                              │ [No se presentó]           │
│[Llamar sig.: T12 Toby]│   │                              │ ─ [Cancelar turno]         │
│ ○ Llegada  ◉ Cola (12)│   └──────────────────────────────┴────────────────────────────┘
└───────────────────────┘
Order mode (phone): each waiting row gets [▲][▼] on the right; bottom bar → [ Listo ].
```

## 13. Open questions (round 3) — blocking only

1. **Confirm the suggested format `2026-17`.** Is the year the year of *registration*? Is `2026-0017` a
   different number from `2026-17`?
   *Default:* yes, year of registration. Padded and unpadded are distinct strings; the uniqueness check only
   folds case and spaces.
2. **Is the owner's phone required?**
   *Default:* yes, with an explicit «No tiene teléfono» escape, because the phone is the main dedupe key and
   the WhatsApp channel. DUI stays optional.
3. **Is «Emergencia» only a priority flag, or also the visit's motivo?** (We removed the separate chip.)
   *Default:* one switch that does both: it pins to the top and records motivo `EMERGENCY`.
4. **Where does a reintegrated no-show go: its original place, or the end of the line?**
   *Default:* original place (it was being called), movable by hand.
5. **When is "end of day"?**
   *Default:* automatic at 23:59 clinic time, no manual «Cerrar jornada» button (a mis-tap would no-show
   everyone). If the PO wants it at closing time (e.g. 13:00 on Mon/Thu), it becomes a configured hour.
