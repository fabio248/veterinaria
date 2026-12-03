# Dynamic expediente + form builder — design spec (draft v1, 2026-11-30 — round 2: aligned with the clinic's real Google Form and infographics)

Status: **design only**, nothing implemented. Base: `feat/clinical-test-isolation-v2` (draft PR #15, tip of
the #12 → #13 → #14 → #15 stack). Language rule as in the arrival spec: code, DB and docs in English;
every user-facing string in Spanish (es-SV) from typed catalogs.

Inputs: Gustavo's request (below), `agent-os/product/discovery/current-expediente-form.md` (paper form),
`current-google-form.md` (the clinic's interim Google Form, "the real requirements document"), and what
the stack already models: `Patient`, `Person`, `Visit`, `Consultation` (SOAP + vitals + `physicalExam` +
`extraData` JSON, `version` optimistic lock, DRAFT → CLOSED, DB triggers), the redacted/versioned audit
helpers and the `consultations:read` / `consultations:write` permissions.

> "An expediente will need several fields and we have some of them. I'd like a basic expediente for the
> pet, plus a form builder that lets them add or remove different types of fields in the future. […] There
> is some basic/required information, but as they mature their process they can add or remove additional
> fields and mark them required or optional. It's dynamic."

## 1. Goals and non-goals

Goals
- A **fixed core** the system relies on (identity, lifecycle, triage-relevant vitals, closing rule).
- **Configurable fields** that clinic admins add, retire, reorder, relabel and mark required/optional,
  with no code, schema or migration change.
- **No data is ever lost**: every value stays readable with the meaning (label, unit, options) it had when
  it was captured.
- Validation on the server generated from the definition; every change audited.
- Vets fill the form in as few taps as today; no lost state.

Non-goals (v1)
- Repeating groups (vaccination / deparasitation grids). They are rows with their own lifecycle and
  reminders: model them as real tables later (§12).
- File/photo fields, computed fields, conditional visibility, per-species forms (all v2 candidates, §12).
- A general-purpose survey engine. Two forms only: **Consulta** and **Datos del paciente**.

## 2. Fixed core vs configurable

Rule of thumb: a field is **core** when code depends on it (lifecycle, search, queue, alerts, closing
rule, reporting the clinic has asked for) or when it has DB-level guarantees. Everything else is
**configurable**.

### 2.1 Patient (`Patient` / `Person`, already in develop)

| Field | Where | Notes |
|---|---|---|
| fileNumber, name, species (+other), sex, breed, birthDate (+estimated), owner, photoUrl | **core** (exists) | Search, dedupe, header, numbering depend on them |
| weightKg (last known) | **core** (exists) | Kept as a cache of the latest consultation weight |
| Alergias | **core, to add** (recommendation) | Clinical alert banner (design-system rule 6). Code must find it → not configurable. Open question Q3 |
| Estado reproductivo | configurable (seed) | Select: Entero · Castrado/Esterilizada · Desconocido |
| Color | configurable (seed) | Short text |
| Comportamiento / manejo | configurable (seed) | Multiselect from the clinic's behaviour collars (infographic): Precaución · Nervioso · Amistoso · No amistoso · No alimentar · Entrenado · Con discapacidad. Replaces free-text «Temperamento». Shown on the patient header as text + icon, never colour alone |
| Requiere bozal | configurable (seed) | Sí/No |
| Necesidades especiales | configurable (seed) | Long text |
| Observaciones | configurable (seed) | Long text |

Species: the real form offers Canino · Felino · Ave · Conejo · Reptil · Otro; our enum has no `REPTILE`
(reptiles go to OTHER + detail). Proposed small core change, see Q3b.

The full field-by-field inventory of the clinic's real Google Form, and what the infographics add, is in
[`field-inventory.md`](./field-inventory.md).

### 2.2 Consultation (`Consultation`, PR #12)

| Field | Where | Notes |
|---|---|---|
| status, attendedAt, closedAt, version, patientId, veterinarianId, deletedAt | **core** | Lifecycle + triggers |
| chiefComplaint, subjective, objective, diagnosis, plan (SOAP) | **core** | Closing rule; the skeleton every vet uses |
| weightKg, temperatureC, heartRateBpm, respiratoryRateRpm, capillaryRefillSec | **core** | Typed columns, future out-of-range alerts |
| physicalExam (per body system: normal/anormal/no evaluado + notes) | **core in v1** | Has its own UI model (#14). Making the list of systems configurable is v2 (a `checklist` field type) |
| extraData | **replaced** by `fieldValues` (§3) | Today an unvalidated JSON bag; nothing writes it in the UI |
| Coloración de mucosas | configurable (seed), section «Constantes fisiológicas» | Select, as in the real form: Rosadas · Rosadas pálidas · Ictéricas · Cianóticas |
| % de Deshidratación | configurable (seed), «Constantes fisiológicas» | Select, exactly as the real form writes it: < 5 · 5 - 6 · 7 - 8 · 9 - 11 · 11 - 15 (the overlap at 11 is the clinic's call; labels are editable in the builder) |
| Condición corporal | **not seeded** (decided) | On the paper vitals line («CC») but not in the real Google Form, and the clinic hasn't given a scale. Admins can add it in the builder |
| Motivo de visita | **core** ✓ `QueueEntry.reasons` (`VisitReason[]`) | Captured at arrival, a superset of the form's list (adds Seguimiento, Cirugía). Shown on the consultation once linked to its visit (Q2) |
| Exámenes realizados durante la consulta | configurable (seed), «Exámenes» | Multiselect + «Otro», exclusive «No se realizó» (§4) |
| Exámenes (referidos) | configurable (seed), «Exámenes» | Same; 13 options, rendered as searchable chips |
| Resumen de muestras tomadas | configurable (seed), «Exámenes» | Same |
| Diagnóstico definitivo | configurable (seed), «Resultado» | Long text. Core `diagnosis` is relabelled «Diagnóstico presuntivo» (the clinic's term) |
| ¿Paciente requirió referencia? | configurable (seed), «Resultado» | Sí/No with «Especifique» detail on Sí (§4) |
| Fecha de seguimiento | configurable (seed), «Resultado» | Date |
| Agregar fotografías | **out of scope** (future) | Decided in round 3 (Q9); see §12 |

Core labels follow the clinic's words: `chiefComplaint` = «Breve descripción del motivo de la visita»,
`diagnosis` = «Diagnóstico presuntivo», `plan` = «Tratamiento implementado». The core vitals stay typed
numbers and optional (the real form makes them required text, which is what produced junk data).
T.LL.C. keeps its numeric column; the input offers the form's quick picks «1», «2», «≥ 3» as chips.

Triage (Verde/Amarillo/Rojo) stays on `QueueEntry`; it is not part of the builder.

## 3. Data model

### 3.1 Options considered

| | A. JSONB values + versioned definitions | B. EAV (`field_values` row per value) | C. Hybrid: typed core columns + A |
|---|---|---|---|
| Read one record | 1 row | N rows + pivot | 1 row |
| Prisma 7 ergonomics | `Json` column, typed via zod | Many-row writes, typed value columns, awkward | Same as A |
| Fits existing audit (`runAudited`, `version` lock, redaction) | Yes: one `auditedUpdate` | Each value row needs its own audit/lock story | Yes |
| Fits closed-record trigger (`to_jsonb(NEW)` compare) | Yes, automatically | Needs new triggers on the value table | Yes |
| Cross-record reporting | `jsonb` operators, GIN, expression indexes, a flattening view | Plain SQL | Core columns plain SQL; the rest via the view |
| Validation | One zod schema per form version | Per-row checks, hard to express "required" | Same as A |

**Decision: C (hybrid).** The core stays as typed columns (already built, guarded by CHECKs and triggers,
used by the closing rule and future vital alerts). Configurable values live in one `fieldValues JSONB`
column per record, keyed by a **stable field key**, and every record points to the **exact form version**
it was captured with. EAV is rejected: it multiplies writes, breaks the one-row optimistic lock and the
closed-record trigger, and buys reporting we can get from a view.

### 3.2 Tables (Prisma sketch, not final)

```prisma
enum FormScope { CONSULTATION PATIENT }
enum FormVersionStatus { DRAFT PUBLISHED }

/// One per scope in v1 ("Consulta", "Datos del paciente").
model FormDefinition {
  id        String    @id @default(uuid())
  scope     FormScope @unique
  name      String
  // createdAt/updatedAt/createdById/updatedById per conventions
  versions  FormVersion[]
  fieldKeys FormFieldKey[]
}

/// Immutable once PUBLISHED (DB trigger, like consultations). At most one DRAFT per form
/// (partial unique index). The current version = highest published `number`.
model FormVersion {
  id            String            @id @default(uuid())
  formId        String
  number        Int               // 1, 2, 3… unique per form
  status        FormVersionStatus @default(DRAFT)
  /// FormSchemaV1 (§4), validated by zod before every write.
  definition    Json
  changeSummary Json?             // computed at publish: added / retired / relabeled / required changes
  publishedAt   DateTime?         @db.Timestamptz(3)
  publishedById String?
  version       Int               @default(1) // optimistic lock while editing the draft
  // timestamps + createdById/updatedById, deletedAt (discard a draft)
  @@unique([formId, number])
}

/// Registry of every key ever used in a form, so a key is never reused with another meaning.
model FormFieldKey {
  formId    String
  key       String      // ^[a-z][a-z0-9_]{0,63}$, generated from the first label, immutable
  type      String      // fixed forever for this key
  retiredAt DateTime?   @db.Timestamptz(3)
  @@id([formId, key])
}
```

Record columns (one migration, additive):
- `consultations.formVersionId` (FK, nullable only for rows created before the builder) and
  `consultations.fieldValues JSONB` (CHECK object). `extraData` is migrated into `fieldValues` and dropped
  in a later PR (§10).
- `patients.formVersionId` and `patients.fieldValues JSONB` (CHECK object). Patient values are edited over
  time; history comes from the audit log.

### 3.3 Value encoding (`fieldValues`)

`{ "<fieldKey>": <value> }`, absent key = «sin registrar». Values are plain JSON, interpreted with the
record's own form version:

| Type | Stored value |
|---|---|
| `short_text`, `long_text` | string (trimmed, blank → key removed) |
| `number` | number in the field's unit (unit lives in the definition, never in the value) |
| `date` | `"YYYY-MM-DD"` (clinic dates, no time zone) |
| `boolean` | `true` / `false` (tri-state UI: Sí · No · sin registrar); with `detailWhenYes`: `{ "value": true, "detail": "…" }` |
| `select` | option key string |
| `multiselect` | array of option keys; with «Otro» enabled: `{ "selected": [...], "other": "texto" }` |

Option keys are stable like field keys; labels can change.

## 4. Form definition (FormSchemaV1)

```ts
type FormSchemaV1 = {
  schemaVersion: 1;
  sections: {
    key: string;              // stable
    title: string;            // es-SV
    description?: string;
    fields: FieldDef[];       // array order = display order
  }[];
};

type FieldDef = {
  key: string;                // stable, from FormFieldKey
  type: "short_text" | "long_text" | "number" | "date" | "boolean" | "select" | "multiselect";
  label: string;
  helpText?: string;
  required: boolean;          // see §5.2 for what "required" means per scope
  // type-specific
  maxLength?: number;                     // texts, capped by technical limits
  unit?: string; integer?: boolean;       // number
  min?: number; max?: number;             // number: technical/plausibility bounds, not clinical alerts
  options?: { key: string; label: string; exclusive?: boolean }[]; // select / multiselect
  allowOther?: boolean;                   // adds «Otro: ___» (free text)
  quickPicks?: number[];                  // number: one-tap chips that fill the value (T.LL.C 1 · 2 · 3)
  detailWhenYes?: { label: string };      // boolean: a short text shown only when the answer is Sí
};
```

Behaviours added in round 2 because the real form needs them (inventory gaps G2, G3, G5):
- **Exclusive option** (`exclusive`): «No se realizó» in a multiselect clears the other options, and
  picking another option clears it. Validated on the server too.
- **Sí/No with detail** (`detailWhenYes`): «¿Paciente requirió referencia?» → «Especifique». Stored as
  `true | false | { "value": true, "detail": "…" }`. This is the only conditional display in v1; general
  «mostrar si…» rules stay v2.
- **Quick picks** on numbers: chips that fill the number, so a bucketed paper habit still stores a real
  value.

That is the whole v1 set: no grids, no repeated groups, no file fields (see §12).

The definition is validated by a zod meta-schema: unique keys across the form, keys exist in
`FormFieldKey` with the same type, option keys unique, limits within `CONSULTATION_LIMITS`, at most N
sections/fields (technical caps). Core fields are **not** in the definition; the renderer places them
first (v1: core block, then configurable sections). Letting admins position configurable sections
between core blocks is a v2 nicety.

## 5. Versioning and change semantics

### 5.1 Lifecycle

Admins edit a **draft version** (autosaved, optimistic lock). «Publicar» freezes it: status PUBLISHED,
`publishedAt`, `changeSummary`; a trigger rejects any later update of `definition`. New records use the
latest published version. Nothing is deleted: a discarded draft is soft-deleted.

### 5.2 What "required" means

- **Consulta**: required = **required to close**, never to save a draft (matches the DRAFT → CLOSED model
  and the discovery note that mandatory fields get filled with junk). Checked together with
  `CLOSING_REQUIRED_FIELDS` in `assertClosable`.
- **Datos del paciente**: required = required to save the «Datos del paciente» section. It never blocks
  arrival or queue registration (those only use core fields).

### 5.3 What happens to existing records

Principle: a record is always read with **its own** `formVersionId`. Closed consultations are immutable
(trigger) and never migrate. **Consultation drafts keep the version they were started with** (Gustavo,
2026-12-02): they are edited and checked to close against it, and the server ignores any version a client
sends; consultations started after a publish get the new version. Patient profiles move to the latest
version **when next edited**.

| Change in a new version | Closed consultation / draft started before it | Patient profile when edited next |
|---|---|---|
| Field added | Not shown (wasn't asked) | Appears empty |
| Field removed (retired) | Still shown with its old label | Value kept in `fieldValues`, shown read-only as «Campo retirado» with the old label; never sent back by the client, never deleted |
| Label / help text changed | Shows the label it was captured with | Shows the new label |
| Becomes required | No effect | Needed to close (Consulta) / to save the section (Paciente); shown clearly before the vet tries |
| Becomes optional | No effect | No longer blocks |
| Option relabeled | Old label | New label |
| Option removed | Old label | Value kept, shown as «(opción retirada)»; vet can change it |
| Type or unit change | — | **Not allowed in place.** The builder offers «Reemplazar campo»: retires the old key, creates a new one. Old values stay under the old key, readable |
| Reorder / move to another section | Old layout | New layout |

Because keys are never reused (`FormFieldKey`) and published versions never change, every stored value
can always be rendered with its original meaning. Retired values are excluded from new required checks.

## 6. Validation (server, zod)

- `buildValuesSchema(definition, { mode: "draft" | "close" | "patient" })`: pure function, shared with
  the client for instant feedback, returns a Zod 4 `strictObject` of the active field keys. Each type maps
  to the same building blocks the consultation schema already uses (`nullableText`, measurement, Spanish
  messages that never echo input). `mode: "close"` adds the required checks.
- The server **never** trusts a definition or version id from the client for the rules: it loads the
  record's (or the latest published) version by id inside the transaction, builds the schema, validates,
  and merges retired keys back from the stored row.
- Patch semantics as today: absent = keep, `null` = clear.
- Compiled schemas are memoized per `formVersionId` (published versions are immutable, so the cache never
  goes stale). Payload caps reuse `CONSULTATION_LIMITS.extraData*`.
- Defense in depth: DB CHECKs keep `fieldValues` an object; the builder's meta-schema and the
  `FormFieldKey` registry keep definitions consistent.

## 7. Authorization and audit

- New permission `forms:manage` — «Diseñar los formularios del expediente», admin only in `ROLE_DEFAULTS`
  (and explicitly not derived from the vet deny-list; see PR #13 finding on `ADMIN_ONLY_PERMISSIONS`).
  Builder pages use `requirePagePermission("forms:manage")`; every builder action calls
  `requirePermission("forms:manage")` first. Reading published definitions needs no extra permission
  beyond the record's own (`consultations:read` / `patients:read`).
- Writing values keeps the record's permission: `consultations:write` for Consulta,
  `patients:write` for Datos del paciente.
- Audit: add `FormDefinition`, `FormVersion` (and `FormFieldKey`) to `AuditedModels` / `MODEL_CONFIG` /
  `NO_HARD_DELETE_MODELS`. Draft edits → `auditedUpdate` (definition diff stored whole: it's not patient
  data). Publish → `auditedUpdate` with a new `AuditAction` `PUBLISH` (enum addition) so the bitácora can
  list form changes. Discard draft → `auditedDeactivate`.
- Values: `fieldValues` is clinical content → in `auditKeepValues` it stays redacted, but extend `diff`
  to flatten JSON columns one level (`fieldValues.mucosas: [redactado] → [redactado]`) so the bitácora
  shows **which** fields changed, not only "fieldValues". `formVersionId` keeps its value (not sensitive).
  Patient `fieldValues` get the same redaction (they can hold clinical data).

## 8. Builder UX (admins, desktop/tablet)

Route: `ROUTES.admin.forms` → `/administracion/formularios`, then one page per form.

- **List**: «Consulta» and «Datos del paciente», each with current version, date, who published, and
  «Editar» (opens or resumes the single draft).
Target user: a clinic coordinator who has built Google Forms, not a developer. The bar is
**Google-Forms-level simplicity**. They already know that model (the clinic's current expediente *is* a
Google Form), so the builder copies its interaction model on purpose and adds only what records need
(versions, retiring instead of deleting).

- **Editor = the form itself.** One column of **question cards**, the same layout as Google Forms. It
  looks like the vet's form, so there's no separate mental model. «Vista previa» toggles to the exact vet
  renderer, with a phone/tablet width switch. Core fields appear as **locked grey cards** («Campo del
  sistema») in their place, so admins see the whole form. They can't edit or move them.
- **Card, collapsed**: drag handle, label, type icon + name, «Obligatorio» chip if required.
- **Card, selected** (one click), editing happens inline in the card:
  - label input (focus lands here) and «Ayuda (opcional)»;
  - **type dropdown** with an icon per type: Respuesta corta · Párrafo · Número · Fecha · Sí/No ·
    Opción única · Casillas (varias). These are the Google Forms names the clinic knows, plus Número;
  - type-specific settings appear inline: for choices, an option list that works like Google Forms
    (Enter adds the next option, **pasting several lines creates one option each**, «Agregar “Otro”»,
    «Marcar como “ninguna” (excluye las demás)» on an option). For a number: unidad, decimales sí/no,
    accesos rápidos. For Sí/No: «Pedir detalle si la respuesta es Sí»;
  - footer like Google Forms: **«Duplicar»**, **«Retirar»** (trash-can icon, ghost button, explicit
    label), and the **«Obligatorio» toggle**. For Consulta the toggle reads «Necesario para cerrar la
    consulta».
- **Floating toolbar** next to the selected card: «+ Agregar pregunta» (inserts below the selected
  card, defaults to Opción única with the label focused), «Agregar sección», «Duplicar».
- **Reorder by drag** (handle on cards and sections), with keyboard and accessibility alternatives:
  «Subir» / «Bajar» in the card menu, Alt+↑/↓, and «Mover a sección…». Drag is never the only way (WCAG
  2.5.7).
- **Sections**: a title card + description, collapsible. They can be dragged, duplicated, or retired
  together with their fields (with confirmation).
- **Retire, not delete.** The confirmation says it plainly: «Las consultas anteriores conservan esta
  respuesta. El campo deja de aparecer en las nuevas.» A «Campos retirados» drawer lists them with
  «Restaurar» (the same key comes back; no data is lost). Changing a question's type after it has been
  published opens the «Reemplazar campo» flow (§5.3) with a one-line explanation. Before the first
  publish, the type changes freely.
- **Undo**: «Deshacer» (Ctrl+Z) for the last action, plus a snackbar after retire/duplicate/move.
- **Autosave**: «Guardado» / «Guardando…» indicator like Google Docs. A conflict shows «Otra persona
  editó este borrador» with «Recargar».
- **Guard rails**, shown inline and not as errors on publish: duplicate label in a section → warning;
  a choice with fewer than 2 options → «Agrega al menos dos opciones»; more than about 10 required
  fields → a nudge that mandatory fields get junk answers.
- **Start from what exists**: the seeded v1 forms mirror the clinic's real Google Form (see
  `field-inventory.md`), so admins edit, not author.
- **Publicar**: a review sheet built from `changeSummary` («3 campos nuevos, 1 retirado, “Mucosas” ahora es
  necesario para cerrar») + «¿Cuántas consultas abiertas se verán afectadas?» count, then confirm.
- Design system: semantic tokens only, focus ring untouched, status always icon + text.

## 9. Vet rendering (consultation and patient pages)

- The consultation form (#14) renders: patient header → core (motivo, vitals, physical exam, SOAP) →
  configurable sections, each a collapsible group with «x de y registrados».
- Few taps: `select` = segmented chips (one tap, tap again clears), `multiselect` = toggle chips,
  `boolean` = Sí · No segmented, `number` = numeric keypad with the unit suffix (same as `VitalSignField`),
  `date` = native date input with «Hoy» shortcut. Long option lists (Exámenes referidos, 13 options)
  render as chips with a filter box. An exclusive option («No se realizó») clears the others on tap;
  Sí/No with detail reveals «Especifique» inline; number quick picks (T.LL.C 1 · 2 · ≥ 3) are chips
  beside the input.
- Required-to-close fields carry a «Necesario para cerrar» tag (text, not just color); the close dialog
  lists missing ones and jumps to the first.
- No lost state: values live in the same client form model keyed by field key; the existing draft save +
  unsaved-changes guard (#14) cover them. Retired values render read-only and are never posted.
- Detail / history views render closed consultations with their own version (labels, units, options of
  that time).
- If a newer form version was published while a draft is open, the save response carries the new
  `formVersionId`; the form shows a non-blocking notice «El formulario se actualizó» and re-renders
  without dropping typed values.
- Datos del paciente: a section on `/pacientes/[id]` with «Editar datos» (patients:write).

## 10. Migration path

1. Additive migration: new tables, `formVersionId` + `fieldValues` on `consultations` and `patients`,
   CHECKs, immutability trigger on published `form_versions`, `PUBLISH` audit action.
2. Seed (idempotent, run as part of `prisma db seed`, audited with the seed's system actor) the two v1
   forms with the fields listed as "configurable (seed)" in §2 — published as version 1.
3. Backfill: `consultations.extraData` → `fieldValues` under the same keys (legacy keys registered and
   retired, so they stay readable). The stack is unmerged and `extraData` has no UI writer, so this is
   likely empty; the step exists so we never silently drop data. Closed rows: the backfill must run in
   a migration that temporarily allows it, or (simpler) **land before #12 is merged**, see Q1.
4. A later PR drops `extraData` and `clinicalDataVersion` only after confirming the backfill (or keeps
   them; dropping is optional).

Patient fields already removed from the schema in develop (color, temperamento…, "belong to the dynamic
expediente" per the arrival spec) arrive here as seeded configurable fields: no data to move.

## 11. Phased plan (small PRs)

Stack on `feat/clinical-test-isolation-v2` until #12–#15 merge into develop, then rebase onto develop.

| PR | Content | Depends on |
|---|---|---|
| F1 | Schema + migration (§10.1), `FormSchemaV1` meta-schema, `buildValuesSchema` (pure, unit tests), `forms:manage` permission, audit model config + `diff` flattening | #15 |
| F2 | Form service (create/resume draft, edit, publish, discard; audited, versioned) + seed of v1 forms + backfill | F1 |
| F3 | Consultation service integration: `fieldValues` in create/update/close, required-to-close, retired-key merge, version upgrade of drafts; patient profile service | F2 |
| F4 | Vet rendering: dynamic sections in new/edit/detail/history consultation views; Datos del paciente section | F3 |
| F5 | Builder UI (`/administracion/formularios`), publish review | F2 (parallel with F3/F4) |
| F6 (later) | Reporting view `consultation_field_values` + CSV export; v2 types | F3 |

## 12. Later (v2+ / future)

- **Future (out of scope, Q9)**: a `photo` field («Agregar fotografías», the only real-form field v1 can't
  hold): attachments table + object storage, thumbnails, EXIF stripped.
- **v2**: `checklist` type (configurable physical-exam systems); general conditional visibility
  («mostrar si Motivo = Prequirúrgica»); per-species and per-visit-type forms (the infographics name four
  visit types: consulta, plan profiláctico, seguimiento, cirugía); out-of-range alerts on core vitals.
- **Separate modules, not builder fields** (the infographics' visit flow): vaccination and deworming
  history as real tables printed as the «cartilla de vacunación»; orders for exams/procedures with
  internal vs. referred lab and results later; medications applied vs. home prescription («receta»);
  payment status from colecturía; the student team on a visit; surgery as linked visits
  (prequirúrgica → muestras → lectura de resultados → procedimiento).

## 13. Risks

- **Reporting on JSON**: fine for hundreds/thousands of rows; a field that becomes central to reports
  should be promoted to a core column (a normal migration + backfill from `fieldValues`).
- **Field sprawl / junk data**: admins can add many required fields. Mitigation: required-to-close only,
  publish review shows impact, technical caps on fields.
- **Rules changing under an open draft** (new required field): surfaced before close, never blocks saving.
- **Key/option integrity**: guarded by `FormFieldKey`, immutable published versions and the meta-schema;
  a bug here could make old values unreadable, so F1 needs thorough tests.
- **Audit volume and privacy**: values redacted; flattened diffs make logs useful without leaking content.
- **Interaction with #12's closed-record trigger**: `fieldValues` and `formVersionId` are covered by
  the `to_jsonb` comparison automatically (good), which also means any backfill of closed rows needs a
  deliberate, reviewed migration.
- **Consultation ↔ queue visit link is missing** in the stack (see §14 Q2); the expediente page and the
  consultation screens are not connected yet.

## 14. Decisions (round 3, Gustavo) and remaining questions

Decided — the implementation on `feat/expediente-form-builder` follows these:

1. **Q1** Separate PR, merged after Stanley's #12–#15. All schema changes are new migrations on top of his
   (`20261204120000_add_dynamic_expediente`, `20261204120100_seed_default_forms`); nothing is folded into #12.
2. **Q2** Yes: `Consultation.visitId` (unique). «Iniciar atención» opens the visit's consultation, or the
   new-consultation screen for that visit; the visit reason comes over from the queue.
3. **Q3** Alergias is **not** a core field: it is a configurable field of the seeded «Datos del paciente» form.
4. **Q4** Admins only: `forms:manage`, admin-only.
5. **Q6** Old records show labels and options exactly as captured (each record points at its form version).
6. **Q3b** `REPTILE` added to `PatientSpecies` (new migration).
7. **Q5** Dehydration is a configurable field seeded exactly as the clinic's Google Form writes it
   (< 5 · 5 - 6 · 7 - 8 · 9 - 11 · 11 - 15, overlap included: the clinic's call). Body condition is **not
   seeded** (no source, no scale from the clinic); admins can add it in the builder. Dehydration was
   never a core column in #12 (only the free `extraData` JSON), so nothing moves. `extraData` is
   **deprecated**: the UI never wrote it, the column is kept and never dropped.
8. **Q9** Photos are out of scope (future, see §12); no photo field in v1 or v1.1.
9. **Q10** Staff can edit the visit reason from the consultation. Every change is in the bitácora with
   who / when / which record / field-level before → after; the same for form-builder changes (PUBLISH)
   and configurable-field values. **Decision on redaction:** configurable-field values are logged with
   real values (readable only with `audit:read`); SOAP and vitals stay redacted as #12 built them.
10. **Q7 / Q8** Per-species / visit-type forms stay v2. Q8: required fields of «Datos del paciente» are
    shown and flagged («Faltan datos obligatorios») but don't block saving, because that section
    autosaves (blocking would lose typed data). The seeded patient form has no required fields.

11. **Q-draft** (decided by Gustavo, 2026-12-02, after typed notes were lost: the draft only existed
    after a first manual save and «Marcar como atendido» finished the visit without it):
    - «Iniciar atención» creates the visit's consultation DRAFT at once, in the queue's transaction
      (audited CREATE; idempotent: one per visit, unique `visitId`). A visit in consultation without one
      gets it when its page opens.
    - The draft autosaves (debounced, when focus leaves the form, when the tab is hidden, and before any
      in-app navigation), with «Guardando…» / «Borrador guardado a las …».
    - «Marcar como atendido» closes the consultation too: the queue's FINISH closes the visit's draft and
      completes the visit in one transaction, or, with the core closing fields (motivo, diagnóstico,
      plan) or a configurable «Obligatorio para cerrar» field blank, does neither and returns the blank
      fields (`CONSULTATION_INCOMPLETE`); the consultation screen lists them and focuses the first one.
      The same rule applies wherever «Marcar como atendido» exists (queue detail, expediente).
    - Drafts are never invisible: history and «Última consulta» show them as «Borrador» (to roles with
      `consultations:read`).
12. **Q-devolver** (decided): «Devolver a la cola» is not blocked. It saves the draft first; the draft
    stays on the (cancelled) visit and continues when the visit restarts (the same visit is reopened).
