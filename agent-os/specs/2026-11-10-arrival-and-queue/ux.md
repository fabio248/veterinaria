# UX spec — Flow 1 (Registrar llegada) & Flow 2 (Cola)

Author: UX/UI. Status: proposal. Scope: arrival registration and today's queue, up to
the hand-off into the expediente. Consultation content, auth and roles are out of scope.

Conventions: the doc is English; every string inside «» or in a wireframe is the
literal Spanish (es-SV) UI copy. Copy keys are listed in §11.

---

## 0. The design in one paragraph

A student walks the outdoor line holding a phone in one hand. They open **Llegada**,
tap a large centered search field, type whatever the person says (pet name, responsable
name, DUI, phone, expediente number), and tap the right row. Results are built to tell
five «Canela» apart at a glance. A bottom sheet asks two things: **motivo** (chips) and
**triage** (filled in from the motivo, one tap to change). Then «Agregar a la cola». The
confirmation shows a big **turn number** («Turno 14») to say out loud to the person,
standing in for the paper color card. Then it resets for the next person. If nothing
matches, «Registrar nuevo» opens a short form, prefilled from the query, that asks for
6 things. Inside, the **Cola** screen sorts by triage tier and then arrival time. «Llamar
siguiente» sits at the bottom where a thumb can reach it, and «Iniciar atención» opens
the patient's expediente (an existing one, or the empty one made at the door).

Key opinions (details below):

1. **Triage happens at the door**, filled in from motivo. It replaces the paper color
   cards they already hand out at entry. A docente can re-triage from the queue.
2. **The expediente number is assigned at the door** when a new patient is created, so the
   expediente already exists (empty) when the queue hands off. There is never a "create
   expediente" step later.
3. **Turn number ≠ queue position.** The turn number is a per-day sequence that never
   changes (good for calling out loud). Position changes with triage.
4. **"Anotar sin buscar"** (quick placeholder) keeps the person's place in line when
   search is slow, offline, or the line is long. The entry gets identified later.
5. **Mobile-first responsive.** The base CSS is the 360 px phone. Tablet adds width, and
   desktop (≥ 1024) adds a split view (queue table + detail/expediente pane), inline forms in
   columns and keyboard shortcuts. The behavior is identical across widths (§6).
6. **No swipe-only or drag-only actions.** Everything is a visible button of at least
   48 px, which works with gloves, wet hands and screen readers.

---

## 1. Screen inventory

| # | Screen / surface | Route (proposal) | Device focus |
|---|---|---|---|
| S1 | Llegada — search (idle → searching) | `/llegada` | Phone |
| S2 | Attach sheet: «Agregar a la cola» (motivo + triage + who brings it) | sheet over S1 | Phone |
| S3 | Nuevo paciente (minimal form) | `/llegada/nuevo` (full-screen sheet) | Phone |
| S4 | Confirmation «Turno N» | sheet over S1 | Phone |
| S5 | Cola de hoy (list) | `/cola` | Phone + desktop |
| S6 | Queue entry detail sheet (actions) | sheet over S5 | Phone + desktop |
| S7 | Identify placeholder («Identificar paciente») — reuses S1 in "identify" mode | sheet over S5 | Phone + desktop |
| S8 | Desktop front desk: split view, Cola table + right pane (detail / Llegada / expediente) | `/cola` at ≥ 1024 px | Desktop |

Every screen is designed **phone-first** and adapts at 768 / 1024 / 1440 px. §6 has the breakpoint scale, the SCSS mixins, and phone + desktop wireframes for each screen.

Navigation on phone: a bottom tab bar with two tabs, **«Llegada»** and **«Cola»**
(the Cola tab shows a badge with the number waiting). The bar hides while the keyboard is
open. Other app sections (Pacientes, etc.) live behind a «Más» tab later. Not in scope.

---

## 2. Flow 1 — Registrar llegada

### 2.1 State machine (S1)

```
           tap field / "/" key
  IDLE ─────────────────────────▶ FOCUSED (empty query)
   ▲                                  │ type ≥ 2 chars (≥ 1 if digit)
   │ «Cancelar» / clear + blur        ▼
   └────────────────────────────── TYPING ──debounce 250ms──▶ LOADING
                                      ▲                         │
                                      │ edit query              ├─▶ RESULTS
                                      └─────────────────────────┤─▶ NO_RESULTS
                                                                ├─▶ ERROR (server)
                                                                └─▶ OFFLINE
  RESULTS ──tap row──▶ (row already queued today?) ──yes──▶ DUPLICATE_WARNING
                              │ no
                              ▼
                        ATTACH SHEET (S2) ──«Agregar a la cola»──▶ SUBMITTING ──▶ SUCCESS (S4)
  NO_RESULTS ──«Registrar nuevo»──▶ S3 ──«Guardar y agregar»──▶ SUBMITTING ──▶ SUCCESS (S4)
  SUCCESS ──«Siguiente llegada» / auto after 8s──▶ FOCUSED (query cleared, keyboard up)
```

### 2.2 IDLE

```
┌──────────────────────────────┐
│ Llegadas · Lun 10 nov   ≡ 12 │  ← "12 en espera", taps to Cola
│                              │
│                              │
│        Registrar llegada     │  (h1, 24px)
│  Busca primero — así evitamos│
│  duplicar un paciente.       │
│                              │
│ ┌──────────────────────────┐ │
│ │ 🔍 Mascota, responsable, │ │  56px tall, 18px text
│ │    DUI o teléfono        │ │
│ └──────────────────────────┘ │
│                              │
│   Recientes: Canela · Max ·  │  ← last 3 the user registered today (tap = search)
│   Firulais                   │
│                              │
│  [ Anotar sin buscar ]       │  ← secondary, text button
├──────────────────────────────┤
│   ◉ Llegada       ○ Cola (12)│
└──────────────────────────────┘
```

The field sits about 40% down the screen, which is in thumb reach on a 6" phone held
one-handed. The rest of the screen is deliberately empty.

### 2.3 Centered → top transition (FOCUSED)

- **It is the same `<input>` element.** We never swap it for another one. iOS Safari
  only shows the keyboard for a focus that happens inside the user's tap, and swapping
  nodes drops focus and hides the keyboard. The native tap focuses the input. The wrapper
  then gets a modifier class `.arrival--searching`.
- Motion: the wrapper moves to the top with a FLIP transform (measure before/after,
  `translateY`), **180 ms, ease-out**. The heading and helper text fade out (120 ms).
  The tab bar hides. The results region fades in below. Only `transform`/`opacity`
  animate (no layout animation), so there is no jank on low-end Android phones.
- `prefers-reduced-motion: reduce` → no movement, just an instant layout swap.
- A «Cancelar» text button (48×48 hit area) shows up to the right of the field. It
  clears the query, blurs, and goes back to IDLE (reverse animation).
- Lock page scroll at the top while searching so iOS doesn't push the field under the
  notch when the keyboard opens (`position: sticky; top: 0` field + scrolling results
  region).

```
┌──────────────────────────────┐
│ ┌─────────────────────┐      │
│ │ 🔍 can          ⊗  │Cancelar│  sticky, ⊗ = 48px clear
│ └─────────────────────┘      │
│ Escribe al menos 2 letras    │  (FOCUSED with <2 chars)
│                              │
│                              │
│ [ + Registrar nuevo ]        │  ← always available, sticky above keyboard
├──────────────────────────────┤
│        (keyboard)            │
└──────────────────────────────┘
```

### 2.4 Search input behavior

| Attribute | Value | Why |
|---|---|---|
| `type` | `search` | Native clear and "search" semantics |
| `inputmode` | `search` (text) | Must accept letters and digits. **No** numeric toggle: we detect it |
| `enterkeyhint` | `search` | Enter = pick the first result if exactly 1, else close the keyboard |
| `autocomplete` | `off` | Shared devices; no personal autofill |
| `autocorrect` / `autocapitalize` / `spellcheck` | `off` / `none` / `false` | Autocorrect "Canela" → "Canelo" is the classic failure |
| min length | 2 letters, or 1+ digits | Digits are cheap to match exactly |
| debounce | 250 ms | Fewer requests on a bad connection |

The query is **interpreted, not configured**. There are no "search by" pickers:

- `########-#` or 9 digits → DUI (normalize the dash; validate the check digit; exact match).
- 8 digits starting 2/6/7, with or without a dash → phone (exact, also last-8 of +503).
- `C-26-0134` pattern (letter-YY-seq) → expediente number (exact).
- Anything else → name search across **pet name, responsable nombres + apellidos, and
  propietario names**. Accent- and case-insensitive (`jose` = `José`), token order free
  (`lopez maria` = `María López`), prefix matching per token (`can lop` → Canela, López).

A small line under the field says how the query was read, so the user can trust it:
«Buscando por DUI», «Buscando por teléfono», «Buscando por nº de expediente»,
«Buscando por nombre».

Ranking: exact identifier match (DUI/phone/expediente) → pet-name prefix plus responsable
match (`canela lopez`) → pet-name prefix → responsable-name prefix. Within each tier, the
most recent visit comes first. Cap at 20 rows plus «Mostrar más».

### 2.5 RESULTS — the row that tells five «Canela» apart

Each row is **one patient**, since the queue entry is per patient. Row anatomy, in
priority order (the top line is the identity, the second line is "whose", the third line
is "how do I know it's this one"):

```
┌──────────────────────────────────────────┐
│ 🐕 Canela  ♀           C-26-0134    ›    │  line 1: species icon + name (bold 18px) + sex + expediente
│ María López Hernández · tel ····-5512    │  line 2: last responsable (+ masked phone)
│ Mestiza · café · 4 años · últ. visita 3 jun│ line 3: breed · color · age · last visit
└──────────────────────────────────────────┘
```

Rules:

- **The matched field is shown and highlighted.** If the match was on DUI, line 2 shows
  «DUI ········-4 coincide». If it was on a second responsable (not the last one), line 2
  shows that person: «Traída antes por: José Martínez». The user should never wonder
  *why* a row showed up.
- Phone and DUI are **masked to the last 4** except when they are what matched. Outdoors
  in line, other people can see the screen.
- Species is an icon **plus** a text alternative (`aria-label="Canino"`). Sex is a glyph
  plus text for screen readers.
- Age comes from the birth date (or the stored approximate age). Color is free text from
  the record. Both get dropped if empty; the row never shows «—» filler.
- **Badges** (at the right of line 1, text badges, not just color):
  - «En la cola · Turno 6» → already queued today (see DUPLICATE_WARNING).
  - «Fallecido» → grey row, can't be tapped for enqueue (if that status exists).
  - «Alergias» → small warning badge (always-visible clinical flag, as the paper form asks for).
- When a name query returns **≥ 3 rows with the same pet name**, add a sticky hint at
  the top: «Hay 5 “Canela”. Pregunta el apellido o el teléfono del responsable.» It
  teaches the disambiguating question right when it's needed.
- Under each responsable-name match with more than one pet, show a slim footer link:
  «+ Otra mascota de María López». It opens S3 with the responsable already linked, which
  is a very common case.

Example, query `canela`:

```
┌──────────────────────────────┐
│ 🔍 canela          ⊗ Cancelar│
│ Buscando por nombre · 5      │
│ ⓘ Hay 5 “Canela”. Pregunta el│
│   apellido o el teléfono.    │
│ ─────────────────────────────│
│ 🐕 Canela ♀       C-26-0134 ›│
│ María López H. · ····-5512   │
│ Mestiza · café · 4 a · 3 jun │
│ ─────────────────────────────│
│ 🐕 Canela ♀  [En la cola·T6] │
│ Rosa Alvarado · ····-0921    │
│ Chihuahua · beige · 9 a      │
│ ─────────────────────────────│
│ 🐈 Canela ♀       F-25-0412 ›│
│ Ana Ramírez · ····-7788      │
│ Doméstico · carey · 2 a      │
│ ─────────────────────────────│
│ 🐕 Canela ♂       C-24-0057 ›│
│ Traída antes por: Luis Pérez │
│ Labrador · dorado · 7 a      │
│ ─────────────────────────────│
│  … 1 más                     │
│ [ + Registrar nuevo ]        │  sticky above keyboard
└──────────────────────────────┘
```

Row height ≥ 72 px; the whole row is the target (one `<button>`/link per row; no
nested tap targets except the footer link, which gets its own 48 px row).

### 2.6 LOADING, NO_RESULTS, ERROR, OFFLINE

| State | Behavior | Copy |
|---|---|---|
| LOADING (first query) | Skeleton rows only if > 300 ms; otherwise nothing (no flicker) | (sr-only) «Buscando…» |
| LOADING (refining) | **Keep the previous results** (TanStack `placeholderData: keepPreviousData`), dimmed to 60%, plus a 2 px progress bar under the field | — |
| NO_RESULTS | Big primary button; the query is echoed back; one tip based on the query type | «No encontramos “Canela Pérez”.» · tip (name): «Prueba con el DUI o el teléfono del responsable.» · tip (DUI/phone): «Puede estar registrado con otro responsable. Prueba con el nombre de la mascota.» · button «Registrar nuevo paciente» |
| ERROR (5xx) | Inline under the field; keep the query; retry button | «No pudimos buscar. Revisa la señal e intenta de nuevo.» · «Reintentar» · secondary «Anotar sin buscar» |
| OFFLINE (`navigator.onLine === false` or fetch fails with network error) | Persistent amber banner at the top; search disabled with an explanation; quick placeholder offered as the main action | Banner «Sin conexión». Body «No se puede buscar sin conexión. Anota la llegada para no perder su turno; la identificas después.» · «Anotar sin buscar» |

### 2.7 DUPLICATE_WARNING (pet already in today's queue)

Tapping a row that has the «En la cola» badge does **not** open S2. Instead:

```
┌──────────────────────────────┐
│ Canela ya está en la cola    │
│ Turno 6 · posición 4 · Verde │
│ Registrada 8:12 por Ana R.   │
│                              │
│ [   Ver en la cola        ]  │ primary
│ [   Volver a la búsqueda  ]  │
└──────────────────────────────┘
```

There is no "add anyway". The same patient can't hold two active entries on the same day.
If it was entered by mistake, staff fix it from the queue. The same sheet appears
when the **server** rejects an enqueue because someone else enqueued the patient a
second earlier (see §5).

### 2.8 Attach sheet (S2) — «Agregar a la cola»

A bottom sheet that covers about 85% of the screen. Primary button at the bottom (thumb
zone). The keyboard is closed: everything in it is a chip.

```
┌──────────────────────────────┐
│ ▔▔▔                          │
│ 🐕 Canela ♀ · C-26-0134      │
│ María López H.  ⚠ Alergias   │
│ ─────────────────────────────│
│ ¿Quién la trae hoy?          │
│ (●) María López H.           │  default = last responsable
│ ( ) José Martínez            │  other known responsables of this patient
│ ( ) Otra persona…            │  → reveals nombre + teléfono (+ DUI)
│                              │
│ Motivo de la visita          │
│ [Consulta][Emergencia]       │  multi-select chips, 48px
│ [Prequirúrgica][Vacunas]     │
│ [Antiparasitario][Control]   │
│ [Cirugía][Eutanasia]         │
│                              │
│ Triage                       │
│ [● Verde][▲ Amarillo][■ Rojo]│  segmented, one required
│ Sugerido por el motivo       │
│                              │
│ Nota (opcional)  🎤          │  1-line, expands; dictation OK
├──────────────────────────────┤
│ [    Agregar a la cola     ] │  56px, disabled until motivo
└──────────────────────────────┘
```

- **Motivo**: multi-select (as in the Google Form), **at least one** required. Chip labels
  are short; the full name goes in `aria-label`. Order is by frequency, not alphabetical:
  Consulta · Emergencia · Vacunas · Antiparasitario · Prequirúrgica · Control ·
  Cirugía · Eutanasia. The first chip that gets selected is stored as the **primary** motivo.
- **Triage is suggested, never silently forced**:
  - Any motivo = Emergencia → Rojo, with the line «Motivo de emergencia — se sugiere triage Rojo».
  - Only Vacunas/Antiparasitario → Verde, with the line «Vía rápida: vacunas y antiparasitario» (see §3.3 lane).
  - Otherwise → Verde preselected.
  - If the user changes triage by hand, the suggestion stops overriding it.
- **Who brings it**: defaults to the last responsable. "Otra persona…" adds a
  responsable to this patient (nombre, apellidos, teléfono; DUI optional) without leaving
  the sheet, with the same fields and keyboards as §2.9. This is how rotating responsables
  get captured without a separate admin flow.
- **Nota** is optional free text with `enterkeyhint="done"`. It shows on the queue row
  («vómito desde ayer»). The mic icon is the native dictation hint, not a custom STT.
- Button states: «Agregar a la cola» → «Agregando…» (spinner, disabled) → S4. On error the
  sheet stays open with its data kept: «No se pudo agregar. Reintentar».

### 2.9 Nuevo paciente (S3) — minimal form

Goal: **the fewest fields that still let us find this patient again next Monday and
reach the responsable.** Everything else gets filled in the expediente later.

**Required (6):** pet name · especie · sexo · responsable nombres · responsable
apellidos · **teléfono or DUI** (at least one). Plus motivo + triage from S2 (same block,
same rules).
**Optional, visible:** DUI (when a phone was given), raza, edad aproximada.
**Not here:** email, dirección, color, peso, birth date, esterilizado, alergias. These
belong to the expediente/consultation.

Field order follows the conversation at the door: the student has just typed the pet's
name or a person's identifier, so that gets prefilled, and then they ask about the
person. **Phone before names**, because phone and DUI are the dedupe keys: we check them on blur.

```
┌──────────────────────────────┐
│ ←  Nuevo paciente            │
│ Lo mínimo para empezar.      │
│ ── Mascota ──────────────────│
│ Nombre *                     │
│ [Canela                    ] │ ← prefilled from query if text
│ Especie *                    │
│ [Canino][Felino][Ave][Conejo]│
│ [Roedor][Otro]               │
│ Sexo *                       │
│ [Macho][Hembra][No se sabe]  │
│ ── Responsable ──────────────│
│ Teléfono                     │
│ [7012-5512                 ] │
│ ⓘ Ya existe: María López H.  │ ← dedupe hit on blur
│   [Usar a María López]       │
│ DUI                          │
│ [________-_                ] │
│ Nombres *     Apellidos *    │
│ [María    ] [López Hernández]│
│ ── Visita ───────────────────│
│ Motivo * (chips)  Triage *   │
│ + Más datos (raza, edad)     │ ← collapsed
├──────────────────────────────┤
│ [  Guardar y agregar a la cola ]│
└──────────────────────────────┘
```

On phones the names stack vertically. Side-by-side is only for widths ≥ 400 px.

| Field | Element / attrs | Validation & copy |
|---|---|---|
| Nombre de la mascota | `type=text`, `autocapitalize=words`, `autocorrect=off`, `enterkeyhint=next`, `maxlength=60` | «Escribe el nombre de la mascota» |
| Especie | radio chips (6) | «Elige la especie». «Otro» reveals `Especifique` (text). **Do not list wildlife species**, as the meeting asked. |
| Sexo | radio chips (3) | «No se sabe» is allowed |
| Teléfono | `type=tel`, `inputmode=tel`, `autocomplete=off`, mask `####-####`, accepts +503 | «Debe tener 8 dígitos». Normalized to E.164 for WhatsApp later |
| DUI | `type=text`, `inputmode=numeric`, mask `########-#`, check-digit validation | «El DUI no es válido. Revisa los números.» |
| Nombres / Apellidos | `type=text`, `autocapitalize=words`, `autocomplete=off`, `enterkeyhint=next` | «Escribe el nombre» / «Escribe al menos un apellido» |
| teléfono-or-DUI rule | — | Error on the group: «Necesitamos un teléfono o un DUI para encontrarlo la próxima vez.» |
| Raza (optional) | text + datalist of common breeds per species | — |
| Edad aproximada (optional) | `inputmode=numeric` number + unit chips [años][meses] | Stored as approximate birth date |

Prefill from the query: digits that look like a DUI → DUI; digits that look like a phone →
Teléfono; text → pet name, with a tiny inline chip «¿“López” es el responsable? Mover»
that moves it into Apellidos. One tap, no guessing dialog.

**Dedupe on blur** (phone or DUI): if a responsable exists, show their name and pets:
«Ya existe: María López H. — mascotas: Canela, Max». Actions: «Usar a María López»
(links the responsable, locks the name fields) or, if the pet is listed, «Es Canela →
agregar a la cola» (jumps to S2 for that patient, discarding the draft). This is the last
net against duplicate patients.

Validation timing: on blur and on submit, never while typing. On submit failure, scroll
to and focus the first invalid field; there is also a summary at the top
«Faltan 2 campos». Errors use `aria-describedby` and `aria-invalid`.

Submit creates responsable (or links one) + patient + **expediente number** + queue
entry in one transaction. Button: «Guardar y agregar a la cola» → «Guardando…».

### 2.10 Confirmation (S4)

```
┌──────────────────────────────┐
│            ✓                 │
│   Canela agregada a la cola  │
│                              │
│         TURNO                │
│          14                  │  96px, the thing to say out loud
│                              │
│  Posición 9 · ● Verde        │
│  Expediente C-26-0135 (nuevo)│  only for new patients
│  Espera estimada ~40 min     │  only once we have data (v2)
│                              │
│ [    Siguiente llegada     ] │ primary → FOCUSED, keyboard up
│      Deshacer                │ text button, 10 s window
└──────────────────────────────┘
```

- Helper line for the student: «Dígale al responsable: turno 14». Turn numbers replace
  the paper color cards. If the clinic keeps handing out cards, the triage color is
  right there to pick the card.
- It auto-advances to «Siguiente llegada» after 8 s of inactivity (the timer pauses on any
  touch). Focus returns to the search input with the keyboard up, so the next person in
  line is one tap away.
- «Deshacer» removes the entry (and the patient + expediente if it was just created, as
  long as nothing else references them). After 10 s it disappears; later removals go
  through the queue.
- Live region announces: «Canela agregada. Turno 14, posición 9.»

### 2.11 «Anotar sin buscar» — placeholder arrival

For offline use, a very long line, or "I'll sort it out inside". It captures only:
«Nombre de la mascota» * and «Nombre del responsable» (one field), plus optional motivo
chips and triage. The entry goes into the queue with arrival time and turn number, and the
badge **«Por identificar»**. It can't be started until someone identifies it (S7: the
same search UI in "identify" mode, then pick a match or «Registrar nuevo», with the
placeholder fields prefilled).

Offline: the placeholder (and only the placeholder) is saved to a local outbox with a
client UUID and `arrivedAt` = tap time, and it shows in the user's own list as
«Pendiente de enviar». It syncs on reconnect. The server orders by `arrivedAt`, so the
person keeps their real place in line. The turn number is given at sync. Until then S4 shows
«Turno: se asigna al recuperar la señal». The student can still tell the person «usted
va después de la señora del perro café», which is what happens today.

Search and full registration need the network in v1 (offline search would mean mirroring
patient PII onto student phones, which isn't worth it).

---

## 3. Flow 2 — Cola de hoy

### 3.1 Data shown, ordering, lanes

Entry statuses (user-facing label ← internal):
«En espera» ← `WAITING` · «Llamado» ← `CALLED` · «En atención» ← `IN_PROGRESS` ·
«Atendido» ← `DONE` · «No se presentó» ← `NO_SHOW` · «Retirado» ← `REMOVED`.

Order of «En espera»: **triage tier (Rojo → Amarillo → Verde), then arrival time**
(earliest first). Manual moves only happen through explicit actions (§3.4).

**Vía rápida lane**: entries whose motivos are *only* Vacunas/Antiparasitario go in
their own section, since the clinic said these shouldn't wait behind consultations. On the
phone it's a segmented control at the top: «Consultas (9) | Vía rápida (4)», and Rojo
entries are always pinned above both. On desktop the two lists sit side by side.

### 3.2 Phone layout

```
┌──────────────────────────────┐
│ Cola de hoy · Lun 10 nov     │
│ 13 en espera · 3 en atención │
│ · 21 atendidos               │
│ [Consultas 9 | Vía rápida 4] │
│ ─ ■ ROJO ────────────────────│
│ T12 🐕 Toby ♂   ■ Rojo  5 min│
│     Emergencia · Luis Pérez  │
│     “atropellado”            │
│ ─ ▲ AMARILLO ────────────────│
│ T03 🐈 Misha ♀ ▲ Amar. 48 min│
│     Consulta · Ana Ramírez   │
│ ─ ● VERDE ───────────────────│
│ T05 🐕 Canela ♀ ● Verde 41 min│
│     Consulta · María López H.│
│ T07 🐕 Max ♂ [Nuevo]  35 min │
│     Prequirúrgica · R. Díaz  │
│ T09 🐕 Firulais [Por identif.]│
│     Consulta · “Don Carlos”  │
│ ─ EN ATENCIÓN (3) ▸ ─────────│ collapsed
├──────────────────────────────┤
│ [ Llamar siguiente: Toby T12]│ 56px, names who will be called
├──────────────────────────────┤
│   ○ Llegada       ◉ Cola (13)│
└──────────────────────────────┘
```

Row anatomy: **turn number** (big, monospaced, `T12`) · species icon · pet name · sex ·
triage badge (shape + word + color: ● Verde, ▲ Amarillo, ■ Rojo) · wait time
(«5 min», «1 h 10 min», updated each minute) · line 2: primary motivo (+N) · responsable
· line 3 (if any): the nota in quotes. Badges: «Nuevo» (first visit, empty expediente),
«Por identificar», «⚠ Alergias», «Llamado» (pulsing outline when
`prefers-reduced-motion` allows it, otherwise a static thick border).

Wait time turns bold after 60 min (no red: red is reserved for triage).

### 3.3 Calling and starting

- **«Llamar siguiente»** (sticky bottom, thumb zone). The label names the patient who
  will be called, so nobody calls blind. Tap → the server atomically claims the next
  `WAITING` entry for this user → status `CALLED` → the caller sees a sheet:

```
┌──────────────────────────────┐
│ Llamando                     │
│ Turno 12 — Toby              │  big, read it out loud
│ Luis Pérez · Emergencia      │
│                              │
│ [     Iniciar atención     ] │ primary → expediente
│ [  No responde  ]            │ → «No se presentó» (undo)
│ [  Devolver a la cola ]      │ → back to WAITING, same place
└──────────────────────────────┘
```

- **«Iniciar atención»** → `IN_PROGRESS`, `attendedBy = currentUser.id`, `startedAt`,
  then navigate to the expediente (§4). A user can also start any row directly from its
  detail sheet (S6), for example a docente picking a specific case.
- **«No responde»** → `NO_SHOW` right away, with a 10 s «Deshacer». If the person shows
  up later, «Reintegrar» on the entry (in the «No se presentó» list) puts it back to
  `WAITING` **with its original arrival time** (their place was theirs). This is simpler
  than skip counters.

### 3.4 Entry detail sheet (S6) — all actions

Tap any row:

```
┌──────────────────────────────┐
│ T05 🐕 Canela ♀ · C-26-0134  │
│ María López H. · 7012-5512   │
│ Consulta · ● Verde · 41 min  │
│ Registrada 8:05 por Ana R.   │
│ ─────────────────────────────│
│ [     Iniciar atención     ] │
│ [ Ver expediente ]           │ read-only peek, no status change
│ [ Cambiar triage ]  ● ▲ ■    │ inline segmented
│ [ Editar motivo / nota ]     │
│ [ Pasar al frente ]          │ first within its tier
│ [ Marcar: no se presentó ]   │
│ [ Quitar de la cola ]        │ destructive, asks why
└──────────────────────────────┘
```

- **Reorder** = «Pasar al frente» (top of its tier) and changing triage. On phone there is no
  drag-and-drop: it doesn't work with gloves, and it's easy to trigger by accident while
  scrolling. On desktop, drag handles are allowed **with** keyboard equivalents
  (Alt+↑/↓) and the same buttons. Each manual move writes a small history line
  («Movida al frente por Dr. X, 9:40») shown in S6 so others aren't confused.
- **Quitar de la cola** asks for a reason with chips «Registro por error» · «Se retiró» ·
  «Duplicado», then confirms: «¿Quitar a Canela de la cola?» [Quitar] [Cancelar], with
  undo toast. It is soft (status `REMOVED`) and shown under a «Retirados» filter.
- «Por identificar» entries show **«Identificar paciente»** in place of «Iniciar atención».
- `IN_PROGRESS` rows show «Continuar atención» (opens expediente), «Finalizar» (→ `DONE`),
  and «Devolver a la cola» (wrong patient, docente not available).

Who can do what: anyone authenticated can enqueue, call, start, and mark no-show. Change
triage, Pasar al frente and Quitar are allowed to everyone but logged with who did it
(see Open questions; docente-only is an option).

### 3.5 Empty and edge states

| State | Copy |
|---|---|
| No entries today | «Aún no hay nadie en la cola.» + «Registrar llegada» |
| All attended | «No hay pacientes en espera. 21 atendidos hoy.» |
| Non-clinic day (not Mon/Thu) | No blocking. Subtle note «Hoy no es día de consulta» (the clinic may open on special days) |
| Offline | Amber banner «Sin conexión — la cola puede no estar al día. Última actualización 9:41.» Actions that change state are disabled with that explanation |
| Stale data | «Actualizado hace 2 min» in grey under the header; pull-to-refresh plus a «Actualizar» button (not pull only) |

---

## 4. Hand-off: queue entry → expediente

- Every queue entry points to a patient, and every patient has an expediente number from
  creation (§2.9). There is no "create expediente" branch, which kills a whole class of
  "who makes the folder" errors.
- «Iniciar atención» navigates to `ROUTES.patientRecord(patientId, { visit: queueEntryId })`.
  The expediente screen (out of scope) gets the queue entry as context so the new visit is
  tied to today's motivo, triage, responsable-today and nota, **prefilled, not retyped**.
- **Existing patient**: open on the expediente summary with a top banner
  «Atendiendo: turno 5 · Consulta · traída por María López H.» and a «Nueva visita»
  section already started (draft).
- **New patient** (badge «Nuevo»): same route; the expediente shows the banner
  «Primera visita — completa los datos del paciente cuando puedas» and puts the
  patient-data section (raza, color, peso, alergias, esterilizado…) first. Nothing
  becomes required here: a draft state, per the discovery notes.
- **Placeholder**: can't hand off until it's identified (S7). Identifying either links it to an
  existing patient or creates one, and then hands off.
- Back navigation from the expediente returns to the Cola with the row in «En atención».
- «Ver expediente» from S6 opens the same screen **without** changing status (read-only
  banner «Vista previa — no has iniciado la atención» + «Iniciar atención»).

---

## 5. Multi-device concurrency — what users see

Model: the server is the source of truth. Each phone polls the queue every **5 s** while
the Cola tab is visible (TanStack `refetchInterval`, paused in background, refetch on
focus/reconnect). The Llegada tab also refreshes the «En la cola» badges in search results
on each query. SSE can replace polling later without changing the UX.

| Situation | What happens | Copy |
|---|---|---|
| Two students register **different** people at the same moment | Both succeed. Turn numbers come from a server sequence (no collisions); order is by `arrivedAt` | — |
| Two students enqueue the **same existing patient** | First wins. The second gets DUPLICATE_WARNING (§2.7) with who and when | «Canela ya está en la cola · agregada por Ana R. hace 20 s» |
| Two students create the **same new patient** (neither found it) | Server re-runs the phone/DUI dedupe in the save transaction. The second sees «Este responsable ya fue registrado hace un momento» with «Usar a María López» / «Es Canela → ver en la cola». Name-only collisions (no phone/DUI match) are allowed, and the row is flagged «Posible duplicado» for later cleanup at the desk | as written |
| Two people tap **«Llamar siguiente»** at once | Atomic claim: each gets a *different* patient. Both labels may have said "Toby"; the loser's sheet says so | «Toby ya fue llamado por Dr. Ramos. Te tocó: Turno 3 — Misha» |
| Someone acts on a row that changed (e.g. starts a patient already started) | Server rejects (version check). The sheet refreshes in place | «Misha ya está en atención con Br. Gómez.» · «Ver expediente» |
| Desktop at the front desk + phones outside | Same data, same rules. The desktop is just a bigger client. Changes made outside show up within ~5 s, and new rows flash a soft highlight for 2 s (`aria-live="polite"`: «Nueva llegada: Turno 15, Bobby») | — |
| Optimistic updates | Status changes are optimistic, with rollback plus a toast on failure. Enqueue is **not** optimistic for turn number (we wait for the server number; ~1 RTT) | «No se pudo guardar el cambio. Intenta de nuevo.» |

All mutations carry a client-generated idempotency key, so a retry on a flaky connection
never creates a second entry.

---

## 6. Responsive design — mobile-first, phone → tablet → desktop

**Rule: author for the phone first; wider screens *add* layout, never different
behavior.** Base styles (no media query) are the 360 px phone. Each breakpoint is
`min-width` only (no `max-width` queries), so the cascade always reads "phone, plus…".
Every flow works end to end at every width. Desktop adds density, a split view and
keyboard shortcuts. It never adds features that are only on desktop.

### 6.1 Which flows happen on which device

| Flow / task | Primary device | Secondary | Notes |
|---|---|---|---|
| Registrar llegada (walking the line) | **Phone** (360–430 px, portrait, one hand) | Desktop at front desk (walk-ins at the door) | Must be perfect at 360 px with the keyboard open (~300 px of usable height) |
| Nuevo paciente | **Phone** | Desktop (front desk) | Desktop gets 2-column form |
| Anotar sin buscar | **Phone** only in practice | — | Offline/outdoor use |
| Cola — watching / «Llamar siguiente» / «Iniciar atención» | **Phone** (students, docentes in the consultorio) | Tablet on a stand, desktop | |
| Cola — overseeing, re-triage, reorder, cleanup, identify placeholders, duplicates | **Desktop** (front desk / coordination) | Tablet | Same actions exist on phone, they're just faster here |
| Hand-off → expediente | Phone **and** desktop | | Desktop opens it in the right pane (split view); phone does a full-screen navigation |

### 6.2 Breakpoint scale

| Token | min-width | Target | Layout |
|---|---|---|---|
| (base) | 0 | Phones 360–430 px (design at **360**, verify at 320 so nothing breaks) | Single column, bottom tab bar, bottom sheets |
| `$bp-phone-lg` | 480 px | Large phones / landscape phones | Same layout; side-by-side short fields (Nombres/Apellidos) |
| `$bp-tablet` | 768 px | Tablets portrait, small laptops split screen | Single column but max-width 640 px centered for forms; sheets become centered dialogs (max 560 px); tab bar moves to a top bar |
| `$bp-desktop` | 1024 px | Front-desk desktop, tablets landscape | **Split view**: Cola list + right pane (detail / Llegada / expediente); queue becomes a table |
| `$bp-wide` | 1440 px | Coordination monitors | Three-column option: Cola · detail · Llegada always visible; max content width 1600 px |

Breakpoints are content-driven: 1024 is where the queue table columns (turn, patient,
motivo, responsable, triage, wait, actions) stop truncating next to a 400 px pane.

### 6.3 SCSS approach (fits `agent-os/standards/css`)

Add breakpoints and touch sizes to the **same** token file the standard mandates
(`src/styles/_variables.scss`, no second token file), plus one mixin partial:

```scss
// src/styles/_variables.scss  (additions)
$bp-phone-lg: 480px;
$bp-tablet: 768px;
$bp-desktop: 1024px;
$bp-wide: 1440px;

$touch-min: 48px;       // every interactive target, all widths
$touch-primary: 56px;   // primary full-width actions on touch layouts
$pointer-min: 36px;     // dense rows on desktop when (pointer: fine) — never below this
```

```scss
// src/styles/_mixins.scss
@use 'variables' as *;

@mixin from($bp) {                       // mobile-first: min-width only
  @media (min-width: $bp) { @content; }
}

@mixin fine-pointer {                    // mouse/trackpad: allow denser UI
  @media (hover: hover) and (pointer: fine) { @content; }
}

@mixin reduced-motion {
  @media (prefers-reduced-motion: reduce) { @content; }
}
```

Usage stays inside the flat-BEM rule (media queries nested inside the selector, which
the standard allows):

```scss
@use '../../styles/variables' as *;
@use '../../styles/mixins' as *;

.queue-row { min-height: 72px; }
.queue-row__actions { display: none; }          // phone: actions live in the sheet

.queue-row__actions {
  @include from($bp-desktop) { display: flex; } // desktop: inline row actions
}

.queue-row {
  @include fine-pointer { min-height: 48px; }   // denser only with a mouse
}
```

Rules:
- **Width decides layout, pointer decides density.** A 1024 px touch tablet gets the split
  view but keeps 48 px targets. Only `fine-pointer` lowers row heights (never under
  `$pointer-min`; buttons stay ≥ 40 px).
- Component-level: if a component must adapt to its *container* (the Llegada panel is
  full screen on phone but a 400 px pane on desktop), use **container queries**
  (`container-type: inline-size` on the pane; `@container (min-width: 560px)`), so the
  same `ArrivalSearch` component renders correctly in both places. Wrap it the same way:
  `@mixin container-from($bp)`.
- JS needs breakpoints in one place only (choosing sheet vs. side pane): a `useBreakpoint()`
  hook reading `matchMedia` with values from a TS mirror `src/lib/breakpoints.ts`
  (`as const`, per typed-constants). **Render both trees through CSS when possible**; JS
  switching is only for sheet-vs-pane routing.
- Units: breakpoints in px (predictable), type and spacing in rem, so 200% text zoom
  reflows instead of overflowing.

### 6.4 Touch target sizes

| Element | Phone/tablet (coarse) | Desktop (fine pointer) |
|---|---|---|
| Primary action button | 56 px tall, full width, sticky bottom | 40 px tall, auto width |
| Any button/link/chip | ≥ 48×48 px, 8 px gap | ≥ 36 px tall (hit area), 8 px gap |
| Search field | 56 px | 44 px |
| Result row / queue row | ≥ 72 px | 48 px table row |
| Clear (⊗), close, kebab | 48×48 hit area (icon 24) | 32×32 |

### 6.5 Per-screen adaptation, with wireframes

#### S1 Llegada — search

Phone: as in §2.2–2.5 (centered idle → top on focus, results below, sticky
«Registrar nuevo»).

Tablet (≥ 768): no centered idle animation. The field sits at the top of a 640 px
column, and results show 2 lines per row (breed/age join line 2).

Desktop (≥ 1024): Llegada is the **right pane** of the Cola split view (or full page
at `/llegada` with results in a 2-column card grid at ≥ 1440). Search is always focused
on load, with `/` to refocus. Results are a keyboard-navigable list:

```
Phone (360)                       Desktop right pane (≈ 420 px)
┌──────────────────────────┐      ┌──────────────────────────────────┐
│ 🔍 canela    ⊗ Cancelar  │      │ Registrar llegada            [/] │
│ Buscando por nombre · 5  │      │ [🔍 canela                     ⊗]│
│ ⓘ Hay 5 “Canela”…        │      │ Buscando por nombre · 5 resultados│
│ 🐕 Canela ♀  C-26-0134 › │      │▶🐕 Canela ♀ C-26-0134  María López│ ← ↑/↓ highlight
│ María López · ····-5512  │      │   Mestiza · café · 4a · 3 jun    │
│ Mestiza · café · 4 a     │      │  🐕 Canela ♀ [En la cola · T6]    │
│ 🐕 Canela ♀ [En la cola] │      │   Rosa Alvarado · Chihuahua · 9a │
│ …                        │      │  🐈 Canela ♀ F-25-0412 Ana Ramírez│
│ [ + Registrar nuevo ]    │      │ ↑↓ mover · Enter elegir · Esc borrar│
│ (keyboard)               │      │ [+ Registrar nuevo  (Ctrl+N)]    │
└──────────────────────────┘      └──────────────────────────────────┘
```

Desktop keyboard: `/` focus search · `↑/↓` move · `Enter` select (opens S2 inline) ·
`Esc` clear, then blur · `Ctrl/⌘+N` Registrar nuevo · `Ctrl/⌘+Shift+A` Anotar sin
buscar. The hint line «↑↓ mover · Enter elegir · Esc borrar» only shows with a fine
pointer. Implementation note: on desktop the result list uses `aria-activedescendant`
for the arrow keys (combobox-style) since keyboard is the main input there. On phone it
stays a plain list (§8).

#### S2 Attach (motivo + triage)

Phone: bottom sheet (§2.8). Tablet: centered dialog, 560 px. Desktop: **inline in the
right pane** below the selected result (no modal), in two columns:

```
Desktop right pane
┌──────────────────────────────────────────┐
│ ← 🐕 Canela ♀ · C-26-0134 · ⚠ Alergias    │
│ ¿Quién la trae hoy?   (●) María López H. │
│                       ( ) José Martínez  │
│                       ( ) Otra persona…  │
│ Motivo  [1 Consulta][2 Emergencia][3 Vacunas]│
│         [4 Antiparasitario][5 Prequirúrgica] │
│         [6 Control][7 Cirugía][8 Eutanasia]  │
│ Triage  [V ● Verde][A ▲ Amarillo][R ■ Rojo]  │
│ Nota    [_______________________________] │
│              [Agregar a la cola  Ctrl+Enter]│
└──────────────────────────────────────────┘
```

Digit and letter shortcuts are active only while focus is not in a text field.

#### S3 Nuevo paciente

Phone: single column, full-screen sheet (§2.9). ≥ 480: Nombres/Apellidos side by side.
Tablet: 640 px centered column. Desktop: right pane (or full page at `/llegada/nuevo`
with **2 columns**: Mascota | Responsable, and Visita spanning both):

```
Phone (360)                    Desktop (full page ≥ 1024)
┌────────────────────────┐     ┌────────────────────────────────────────────────┐
│ ← Nuevo paciente       │     │ Nuevo paciente — Lo mínimo para empezar.       │
│ Mascota                │     │ ┌── Mascota ───────────┐ ┌── Responsable ─────┐│
│ Nombre *  [Canela    ] │     │ │ Nombre * [Canela   ] │ │ Teléfono [7012-5512]││
│ Especie * [Can][Fel]…  │     │ │ Especie * [Can][Fel] │ │ DUI      [________-_]││
│ Sexo *  [M][H][No sé]  │     │ │   [Ave][Con][Roe][Ot]│ │ Nombres *  Apellidos*││
│ Responsable            │     │ │ Sexo * [M][H][No sé] │ │ [María  ] [López H. ]││
│ Teléfono [7012-5512 ]  │     │ │ + Más datos          │ │ ⓘ Ya existe: María… ││
│ DUI [________-_]       │     │ └──────────────────────┘ └────────────────────┘│
│ Nombres * [María    ]  │     │ ┌── Visita ─────────────────────────────────── ┐│
│ Apellidos*[López H. ]  │     │ │ Motivo [Consulta][Emergencia][Vacunas]…      ││
│ Visita                 │     │ │ Triage [● Verde][▲ Amarillo][■ Rojo]  Nota[_]││
│ Motivo… Triage…        │     │ └──────────────────────────────────────────────┘│
│[Guardar y agregar]     │     │              [Cancelar] [Guardar y agregar ⌘↵] │
└────────────────────────┘     └────────────────────────────────────────────────┘
```

Tab order on desktop follows the phone's reading order (Mascota → Responsable → Visita),
not visual columns zig-zagging. Field widths fit the content (DUI ≈ 12ch, phone ≈ 11ch)
instead of stretching to 600 px.

#### S4 Confirmation

Phone: full sheet with the 96 px turn number (§2.10), auto-advance after 8 s.
Desktop: a **non-blocking success banner** at the top of the right pane, and the pane
resets to the search, focused, immediately (the front desk doesn't need to read the number
off a phone, they say it from the banner). The new row flashes in the queue on the left.

```
Desktop right pane
┌──────────────────────────────────────────┐
│ ✓ Canela agregada · TURNO 14 · Posición 9│
│   ● Verde · Expediente C-26-0135  [Deshacer]│
│ [🔍 Mascota, responsable, DUI…        ]  │ ← focused, ready for next
└──────────────────────────────────────────┘
```

#### S5 Cola

Phone: card list + sticky «Llamar siguiente» (§3.2). Tablet (≥ 768): same cards in a
640 px column. Landscape tablet/desktop moves into the split view. Desktop: **table +
detail pane**:

```
Desktop ≥ 1024  (split: queue 60% | pane 40%)
┌────────────────────────────────────────────────────┬──────────────────────────────┐
│ Cola de hoy · Lun 10 nov   13 en espera · 3 en at. │ [Detalle] [Registrar llegada]│ ← pane tabs
│ [Consultas 9][Vía rápida 4][En atención 3][Atend.] │                              │
│ Filtrar [🔍           ]   Actualizado hace 3 s      │  T05 🐕 Canela ♀ C-26-0134   │
│ Turno│Paciente     │Motivo      │Responsable│Triage │ Espera│ │  María López H. · 7012-5512  │
│ T12  │🐕 Toby ♂    │Emergencia  │Luis Pérez │■ Rojo │  5 min│ │  Consulta · ● Verde · 41 min │
│ T03  │🐈 Misha ♀   │Consulta    │Ana Ramírez│▲ Amar.│ 48 min│ │  Registrada 8:05 por Ana R.  │
│▶T05  │🐕 Canela ♀  │Consulta    │María L. H.│● Verde│ 41 min│ │  [Iniciar atención]          │
│ T07  │🐕 Max ♂ Nuevo│Prequirúrg.│R. Díaz    │● Verde│ 35 min│ │  [Ver expediente]            │
│ T09  │Firulais Por id.│Consulta │“Don Carlos”│● Verde│ 30 min│ │  Triage [●][▲][■]            │
│                                                    │  [Pasar al frente]           │
│ [Llamar siguiente: Toby T12  (L)]                  │  [No se presentó] [Quitar]   │
└────────────────────────────────────────────────────┴──────────────────────────────┘
```

- Columns: Turno · Paciente (icon, name, sex, badges) · Motivo · Responsable · Triage ·
  Espera · hover/focus actions (Iniciar ▸). Sorting is fixed (triage → arrival) and the
  headers aren't clickable for sorting, because a different order on the desk than on the
  phones would cause wrong calls. Text filter only.
- Selecting a row (click or ↑/↓) fills the right pane with S6. «Iniciar atención» loads
  **the expediente into the right pane**, which widens to 60/40 the other way (queue
  shrinks to a compact list: turn + name + triage), so the desk keeps an eye on the queue
  while working a record. `Esc` / «← Cola» restores the split.
- Desktop shortcuts: `L` llamar siguiente · `↑/↓` select row · `Enter` open detail ·
  `I` iniciar atención · `T` cycle triage (with confirmation toast) · `/` jump to
  Registrar llegada tab · `?` lists shortcuts. All are disabled while typing in a field.
- Reorder: no drag needed. «Pasar al frente» + Alt+↑ in the table.
- ≥ 1440: three columns, Cola table · Detalle · Registrar llegada (always visible), for a
  coordination monitor.

#### S6 Entry detail / actions

Phone: bottom sheet (§3.4). Tablet: centered dialog. Desktop: right pane (above), with
actions as a vertical button list. Destructive actions sit at the bottom, separated.

#### Hand-off to expediente

Phone: full-screen route, with a back button to Cola. Desktop: expediente in the right
pane of the split view (URL still changes to `ROUTES.patientRecord(...)`, so the browser
back button and deep links work). Opening it in a new tab (Ctrl/⌘-click) gives the
full-page expediente.

### 6.6 Navigation chrome by breakpoint

| Width | Chrome |
|---|---|
| base–767 | Bottom tab bar «Llegada · Cola (n)»; hidden while the keyboard is open; header is just the title + count |
| 768–1023 | Top bar with the same two tabs + user menu; no bottom bar |
| ≥ 1024 | Left rail (icons + labels: Cola, Llegada, Pacientes…) collapsed to 64 px; content split view |

### 6.7 Testing matrix

Verify each screen at 320, 360, 390, 430 (portrait), 740 (landscape phone), 768, 1024,
1280, 1440. Test on real devices: a low-end Android (Chrome), an iPhone (Safari, the
keyboard/visualViewport quirks), and a desktop at 1366×768 (the most common clinic/
university monitor). Also at 200% text zoom and with the keyboard open on the phone.

---

## 7. Outdoor, one-handed, gloves

- **Theme**: these screens default to **light**, even if the OS is in dark mode. Light
  reads better in direct sun, and we offer a manual toggle. Body text is near-black on
  white; aim for **≥ 7:1** (WCAG AAA) for primary text and badges, ≥ 4.5:1 minimum anywhere.
  No light-grey text for anything the user must read (timestamps go at ≥ 4.5:1).
- **Type**: base 17 px, results/rows 18 px names, turn number 96 px on S4 and 22 px
  monospaced in rows. Respect the user's font scaling (rem-based; layouts reflow up to 200%).
- **Targets**: min **48×48 px**, primary actions **56 px** tall full-width, ≥ 8 px between
  adjacent targets. Chips are 48 px tall with generous padding. Clear (⊗) and «Cancelar» are
  never smaller than 48 px.
- **Thumb zone**: primary actions are sticky at the bottom (above the keyboard while typing,
  using `visualViewport` / `interactive-widget=resizes-content`). The top search field
  is fine while the keyboard is up, because the thumb is already low.
- **No precision gestures**: no swipe-only, no long-press-only, no drag on phone. Undo
  is used instead of confirm dialogs for reversible actions (fewer taps in the sun); there
  is one confirm only for «Quitar de la cola».
- **Glare and gloves**: chips show selected state with fill **and** a ✓ icon (not just a
  color tint). Pressed state is visible (darken + 1 px inset) because sweaty/gloved
  taps are uncertain.
- **Interruption-proof**: the S2/S3 draft survives app switch, screen lock and accidental
  back (kept in `sessionStorage` per tab; restored with «Recuperamos lo que estabas
  escribiendo»). It is cleared on submit/cancel.
- **Battery and data**: tiny payloads for search (≤ 20 rows, no photos in v1 results);
  polling stops when the tab is hidden.

---

## 8. Accessibility

- `<html lang="es-SV">` (currently `es`).
- Search: a labeled `<input>` with a visible label for screen readers (`<label class="sr-only">Buscar
  paciente</label>`), and results in a `<ul>` of links/buttons. Use an `aria-live="polite"`
  status that announces «5 resultados» / «Sin resultados» after the debounce, not on each key.
  We **don't** use the combobox pattern; it's a page with a list, which is simpler and
  more robust on VoiceOver/TalkBack.
- Focus management: the transition never moves focus. Opening a sheet moves focus to its
  title; closing returns it to the row that opened it. The confirmation moves focus to
  «Siguiente llegada».
- Sheets are `role="dialog"` + `aria-modal`, Esc/back closes, and focus is trapped.
- Triage is never color-only: shape + word in every badge (● Verde, ▲ Amarillo, ■ Rojo).
  The palette is tested for deuteranopia (Amarillo vs. Verde).
- Chips are `role="checkbox"` (motivo) / `role="radio"` within `radiogroup` (triage, especie,
  sexo), or native inputs styled as chips (preferred).
- Wait times use `<time>`, and rows have an accessible name like «Turno 5, Canela, canino,
  hembra, triage verde, espera 41 minutos, consulta, responsable María López».
- Motion: every animation is gated on `prefers-reduced-motion`.
- Errors: inline, `aria-invalid`, `aria-describedby`, plus a summary with links to fields.

---

## 9. Visual tokens needed (`src/styles/_variables.scss`)

Per the SCSS standard (no raw hex, shared `$radius`): add `$triage-green`,
`$triage-yellow`, `$triage-red` (+ `-surface` and `-on` variants for badge background/text),
`$warning` (offline banner), `$highlight` (matched-text mark), `$focus-ring`,
`$surface-raised` (sheets), `$shadow-sheet`, `$radius` / `$radius-pill` (chips).
BEM blocks follow the file names, e.g. `.arrival-search`, `.search-result-row`,
`.attach-sheet`, `.new-patient-form`, `.arrival-confirmation`, `.queue-list`,
`.queue-row`, `.queue-entry-sheet`, `.triage-badge`, `.chip`. The search transition is
modifier `.arrival-search--active`.

---

## 10. Interface assumptions (for the backend / auth teams)

- `currentUser: { id: string; displayName: string; role: 'student' | 'docente' | 'coordinator' }`.
  `displayName` is shown as «por Ana R.» (short form: first name + initial).
- Search endpoint returns per patient: id, name, species, sex, breed, color, approx age,
  expediente number, alergias flag, lastVisitAt, responsables[] (name, masked phone/DUI,
  isLast), matchedOn (`petName | responsableName | dui | phone | expediente`) +
  matchedResponsableId, todayQueueEntry (turn, position, status) | null.
- Queue entry: id, turnNumber, arrivedAt, status, triage, motivos[], primaryMotivo, lane,
  note, patientId | placeholder{petName, responsableName}, responsableTodayId,
  createdBy, calledBy/attendedBy, version (for optimistic concurrency).

---

## 11. Copy catalog (es-SV)

Organize copy as typed per-feature catalogs: `src/modules/queue/copy.es.ts` and
`src/modules/arrival/copy.es.ts` exporting `as const` objects (with functions for
interpolation), so a typo in a key fails to compile. A future i18n library can wrap them.
Keys below are the proposal.

```ts
export const arrivalCopy = {
  title: 'Registrar llegada',
  subtitle: 'Busca primero — así evitamos duplicar un paciente.',
  searchLabel: 'Buscar paciente',
  searchPlaceholder: 'Mascota, responsable, DUI o teléfono',
  cancel: 'Cancelar',
  clear: 'Borrar búsqueda',
  minChars: 'Escribe al menos 2 letras',
  readAs: { dui: 'Buscando por DUI', phone: 'Buscando por teléfono',
            record: 'Buscando por nº de expediente', name: 'Buscando por nombre' },
  results: (n: number) => (n === 1 ? '1 resultado' : `${n} resultados`),
  sameNameHint: (n: number, name: string) =>
    `Hay ${n} “${name}”. Pregunta el apellido o el teléfono del responsable.`,
  broughtBefore: (name: string) => `Traída antes por: ${name}`,
  matched: { dui: 'DUI coincide', phone: 'Teléfono coincide' },
  lastVisit: (d: string) => `últ. visita ${d}`,
  otherPetOf: (name: string) => `+ Otra mascota de ${name}`,
  showMore: 'Mostrar más',
  noResults: (q: string) => `No encontramos “${q}”.`,
  tipName: 'Prueba con el DUI o el teléfono del responsable.',
  tipId: 'Puede estar registrado con otro responsable. Prueba con el nombre de la mascota.',
  registerNew: 'Registrar nuevo paciente',
  registerNewShort: 'Registrar nuevo',
  quickAdd: 'Anotar sin buscar',
  searchError: 'No pudimos buscar. Revisa la señal e intenta de nuevo.',
  retry: 'Reintentar',
  offlineBanner: 'Sin conexión',
  offlineBody: 'No se puede buscar sin conexión. Anota la llegada para no perder su turno; la identificas después.',
  recents: 'Recientes',
  keyboardHint: '↑↓ mover · Enter elegir · Esc borrar',
  badge: { inQueue: (t: number) => `En la cola · Turno ${t}`, allergies: 'Alergias',
           deceased: 'Fallecido', new: 'Nuevo', unidentified: 'Por identificar' },
  duplicate: {
    title: (pet: string) => `${pet} ya está en la cola`,
    detail: (t: number, p: number, triage: string) => `Turno ${t} · posición ${p} · ${triage}`,
    by: (time: string, who: string) => `Registrada ${time} por ${who}`,
    justNow: (who: string, ago: string) => `agregada por ${who} ${ago}`,
    viewInQueue: 'Ver en la cola',
    back: 'Volver a la búsqueda',
  },
  attach: {
    whoBrings: '¿Quién la trae hoy?',      // use «lo» for male patients: '¿Quién lo trae hoy?'
    otherPerson: 'Otra persona…',
    motivo: 'Motivo de la visita',
    triage: 'Triage',
    suggested: 'Sugerido por el motivo',
    emergencySuggest: 'Motivo de emergencia — se sugiere triage Rojo',
    fastLane: 'Vía rápida: vacunas y antiparasitario',
    note: 'Nota (opcional)',
    notePlaceholder: 'Ej.: vómito desde ayer',
    submit: 'Agregar a la cola',
    submitting: 'Agregando…',
    error: 'No se pudo agregar. Reintentar',
  },
  newPatient: {
    title: 'Nuevo paciente',
    subtitle: 'Lo mínimo para empezar.',
    sectionPet: 'Mascota', sectionResponsable: 'Responsable', sectionVisit: 'Visita',
    petName: 'Nombre', species: 'Especie', sex: 'Sexo',
    phone: 'Teléfono', dui: 'DUI', givenNames: 'Nombres', surnames: 'Apellidos',
    more: 'Más datos (raza, edad)', breed: 'Raza', approxAge: 'Edad aproximada',
    years: 'años', months: 'meses', specify: 'Especifique',
    moveToSurname: (w: string) => `¿“${w}” es el responsable? Mover`,
    existing: (name: string, pets: string) => `Ya existe: ${name} — mascotas: ${pets}`,
    useExisting: (name: string) => `Usar a ${name}`,
    isExistingPet: (pet: string) => `Es ${pet} → agregar a la cola`,
    justRegistered: 'Este responsable ya fue registrado hace un momento',
    submit: 'Guardar y agregar a la cola',
    submitting: 'Guardando…',
    missing: (n: number) => (n === 1 ? 'Falta 1 campo' : `Faltan ${n} campos`),
    restored: 'Recuperamos lo que estabas escribiendo',
    errors: {
      petName: 'Escribe el nombre de la mascota',
      species: 'Elige la especie',
      sex: 'Elige el sexo',
      phone: 'Debe tener 8 dígitos',
      dui: 'El DUI no es válido. Revisa los números.',
      givenNames: 'Escribe el nombre',
      surnames: 'Escribe al menos un apellido',
      contact: 'Necesitamos un teléfono o un DUI para encontrarlo la próxima vez.',
      motivo: 'Elige al menos un motivo',
    },
  },
  quick: {
    title: 'Anotar sin buscar',
    petName: 'Nombre de la mascota',
    responsableName: 'Nombre del responsable',
    pending: 'Pendiente de enviar',
    turnPending: 'Turno: se asigna al recuperar la señal',
  },
  done: {
    title: (pet: string) => `${pet} agregada a la cola`,   // «agregado» for male patients
    turn: 'Turno',
    position: (p: number) => `Posición ${p}`,
    newRecord: (n: string) => `Expediente ${n} (nuevo)`,
    tell: (t: number) => `Dígale al responsable: turno ${t}`,
    next: 'Siguiente llegada',
    undo: 'Deshacer',
    sr: (pet: string, t: number, p: number) => `${pet} agregada. Turno ${t}, posición ${p}.`,
  },
} as const

export const queueCopy = {
  title: 'Cola de hoy',
  tab: 'Cola', tabArrival: 'Llegada',
  counts: (w: number, a: number, d: number) =>
    `${w} en espera · ${a} en atención · ${d} atendidos`,
  lanes: { consult: 'Consultas', fast: 'Vía rápida' },
  status: { WAITING: 'En espera', CALLED: 'Llamado', IN_PROGRESS: 'En atención',
            DONE: 'Atendido', NO_SHOW: 'No se presentó', REMOVED: 'Retirado' },
  triage: { GREEN: 'Verde', YELLOW: 'Amarillo', RED: 'Rojo' },
  wait: (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`),
  callNext: (pet: string, t: number) => `Llamar siguiente: ${pet} T${t}`,
  callNextEmpty: 'No hay pacientes en espera',
  calling: 'Llamando',
  callingLine: (t: number, pet: string) => `Turno ${t} — ${pet}`,
  start: 'Iniciar atención',
  continue: 'Continuar atención',
  finish: 'Finalizar',
  noAnswer: 'No responde',
  returnToQueue: 'Devolver a la cola',
  viewRecord: 'Ver expediente',
  changeTriage: 'Cambiar triage',
  editVisit: 'Editar motivo / nota',
  moveToFront: 'Pasar al frente',
  markNoShow: 'Marcar: no se presentó',
  reinstate: 'Reintegrar',
  identify: 'Identificar paciente',
  remove: 'Quitar de la cola',
  removeConfirm: (pet: string) => `¿Quitar a ${pet} de la cola?`,
  removeReasons: { mistake: 'Registro por error', left: 'Se retiró', duplicate: 'Duplicado' },
  removeAction: 'Quitar', cancel: 'Cancelar', undo: 'Deshacer',
  registeredBy: (time: string, who: string) => `Registrada ${time} por ${who}`,
  movedBy: (who: string, time: string) => `Movida al frente por ${who}, ${time}`,
  alreadyCalled: (pet: string, who: string, t: number, next: string) =>
    `${pet} ya fue llamado por ${who}. Te tocó: Turno ${t} — ${next}`,
  alreadyInProgress: (pet: string, who: string) => `${pet} ya está en atención con ${who}.`,
  newArrivalSr: (t: number, pet: string) => `Nueva llegada: Turno ${t}, ${pet}`,
  saveFailed: 'No se pudo guardar el cambio. Intenta de nuevo.',
  empty: 'Aún no hay nadie en la cola.',
  emptyCta: 'Registrar llegada',
  allDone: (d: number) => `No hay pacientes en espera. ${d} atendidos hoy.`,
  notClinicDay: 'Hoy no es día de consulta',
  offline: (t: string) => `Sin conexión — la cola puede no estar al día. Última actualización ${t}.`,
  updatedAgo: (ago: string) => `Actualizado ${ago}`,
  refresh: 'Actualizar',
  possibleDuplicate: 'Posible duplicado',
  recordBanner: {
    attending: (t: number, motivo: string, who: string) => `Atendiendo: turno ${t} · ${motivo} · traída por ${who}`,
    firstVisit: 'Primera visita — completa los datos del paciente cuando puedas',
    preview: 'Vista previa — no has iniciado la atención',
  },
  shortcuts: 'Atajos',
  backToQueue: '← Cola',
  paneTabs: { detail: 'Detalle', arrival: 'Registrar llegada' },
  filter: 'Filtrar',
  columns: { turn: 'Turno', patient: 'Paciente', motivo: 'Motivo', responsable: 'Responsable',
             triage: 'Triage', wait: 'Espera' },
  shortcutHelp: {
    callNext: 'L — llamar siguiente', move: '↑ ↓ — elegir fila', open: 'Enter — ver detalle',
    start: 'I — iniciar atención', triage: 'T — cambiar triage', arrival: '/ — registrar llegada',
    help: '? — ver atajos',
  },
} as const

export const motivoLabels = {   // short chip label / full aria-label
  CONSULTATION: ['Consulta', 'Consulta'],
  EMERGENCY: ['Emergencia', 'Consulta de emergencia'],
  VACCINATION: ['Vacunas', 'Aplicación de vacunas'],
  DEWORMING: ['Antiparasitario', 'Aplicación de antiparasitario'],
  PRE_SURGICAL: ['Prequirúrgica', 'Consulta prequirúrgica'],
  FOLLOW_UP: ['Control', 'Control / Seguimiento'],
  SURGERY: ['Cirugía', 'Cirugía'],
  EUTHANASIA: ['Eutanasia', 'Eutanasia'],
} as const
// Especie: Canino · Felino · Ave · Conejo · Roedor · Otro   Sexo: Macho · Hembra · No se sabe
```

Gender agreement: «agregada/agregado», «traída/traído», «¿Quién la/lo trae?» follow the
patient's sex (default feminine-neutral wording when unknown: «¿Quién trae a Canela?»).
Build these as functions of sex, not string concatenation.

---

## Open questions

1. **Is triage assigned at the door by students, or only by a docente?**
   Default: at the door, by whoever registers, suggested from motivo; docentes re-triage
   from the queue. *Why:* it matches today's paper practice (color cards at entry) and
   keeps one person from becoming a bottleneck. Mis-triage is cheap to fix and logged.
2. **Do we keep handing out physical color cards, or replace them with turn numbers?**
   Default: turn numbers, with the card color shown on S4 for a transition period. *Why:*
   numbers can be called out loud and match the screen; cards can't be traced to a record.
3. **Is "Vía rápida" (vacunas/antiparasitario) a separate lane served in parallel, or just
   higher priority in one list?** Default: a separate lane/tab. *Why:* the clinic said
   these shouldn't wait behind consultations. A lane avoids a quick vaccine pushing a
   45-min-wait consultation further back.
4. **Minimum contact data for a new patient: phone **or** DUI required?**
   Default: at least one of the two. *Why:* without one we can't dedupe or find the patient
   again, and WhatsApp delivery needs the phone. Requiring DUI alone would block people who
   don't carry it.
5. **Should expediente numbers be assigned at the door (on creation) or at first
   consultation?** Default: at the door. *Why:* the hand-off never has to branch, and staff
   can write the number on paper during the transition. The cost is a few numbers "burned"
   by undo/abandoned registrations (acceptable; or reuse within the 10 s undo window).
6. **Do we need offline registration beyond the placeholder?** Default: no, only the
   placeholder outbox. *Why:* full offline search means mirroring patient PII on student
   phones. The placeholder keeps the person's place, which is what matters at the door.
7. **Who may remove entries / reorder (Pasar al frente)?** Default: any authenticated user,
   always logged with name and time. *Why:* the morning rush can't wait for a docente;
   visibility of "who moved it" discourages abuse. Switch to docente-only if abuse shows up.
8. **No-show policy: immediate «No se presentó» on first no-answer, or N retries?**
   Default: immediate, with undo and «Reintegrar» that restores the original arrival time.
   *Why:* simplest rule to explain; restoring the place keeps it fair.
9. **Is the propietario (owner) distinct from the responsable who brings the pet, and do we
   capture both at the door?** Default: at the door we only capture "who brings it today"
   (responsable); propietario is edited in the expediente. *Why:* the person at the door
   often isn't the owner and may not know the owner's details; asking slows the line.
10. **Is a single combined "Nombre completo" acceptable instead of Nombres + Apellidos?**
    Default: keep them split. *Why:* surname is the clinic's own suggested disambiguator for
    «Canela» collisions, and the Google Form already splits them.
11. **Should the system warn on non-clinic days or allow registration freely?** Default: allow,
    show a subtle note. *Why:* special campaigns/surgery days happen; blocking would be wrong.
12. **Dark mode on these screens?** Default: light forced on Llegada/Cola, with a manual toggle.
    *Why:* sunlight legibility outdoors beats OS preference; the global stylesheet currently
    follows `prefers-color-scheme`.
13. **Should the queue reset automatically at end of day, and what happens to entries still
    «En espera»?** Default: the queue is per date; leftover WAITING/CALLED entries auto-close as
    «No se presentó» at midnight and appear in that day's history. *Why:* no manual cleanup,
    and the history stays honest.
14. **Should search show pet photos in results?** Default: not in v1. *Why:* bandwidth outdoors
    and there are no photos in today's data. Revisit once photos exist, since they're the
    best disambiguator.

### Device split (responsive) questions

15. **Is there actually a desktop at the front desk, and what screen size?** Default: assume
    one shared desktop or laptop at 1366×768, plus personal phones. *Why:* that is the most
    common university hardware. The split view is designed to fit 1366 without horizontal
    scroll. If there's no desktop, nothing is lost, because the phone covers every flow.
16. **Do docentes/consultorios use a tablet on a stand to watch the queue?** Default: support it
    (768–1024 gets the split view in landscape with 48 px targets) but don't optimize for it.
    *Why:* cheap to support with the pointer-vs-width rule. No evidence yet that they own tablets.
17. **Should the front desk get a "TV / sala de espera" display of turn numbers?** Default: out
    of scope for v1. Note the queue model (turn numbers) already supports a read-only `/cola/pantalla`
    later. *Why:* the people waiting are outdoors, so a screen inside helps little today.
18. **Who registers arrivals: only the student at the door with a phone, or also the front desk?**
    Default: both, with identical rules, and server-side dedupe makes it safe. *Why:* walk-ins
    who skip the outdoor line still arrive at the desk.
19. **Is the desktop allowed to do the expediente work in the split view, or is consultation
    always on a phone at the point of care?** Default: both (split view on desktop, full screen on
    phone). *Why:* the meeting said students fill records on phones at the point of care, but
    docentes reviewing/finishing records later will use the desktop.
20. **Should the desktop queue allow sorting by column?** Default: no, fixed triage → arrival
    order with a text filter only. *Why:* a different order on the desk than on the phones leads
    to calling the wrong patient.

