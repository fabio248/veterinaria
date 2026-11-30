# Field inventory — the clinic's real Google Form (round 2, 2026-11-30)

Coverage: all 15 screenshots viewed; infographics grupos 8, 10, 11, 12, 13, 14, 15 viewed; grupo 9 (14.5 MB)
could not be rendered in our tools and was read from its text layer (plus its vector colours for the
collar legend).

Source: 15 screenshots of the live Google Form the clinic uses to capture the expediente (kept outside the
repo, `veterinaria-reference/Reference/`). They show the **empty** form only; no personal data was
copied. The screenshots start at «Nombre del responsable»; the header fields above it (Fecha de
atención, N° de expediente) come from the earlier transcription in
`agent-os/product/discovery/current-google-form.md`, which these screenshots confirm field by field.

Legend for **Maps to**: **Core** = typed column (✓ exists in develop / #12–#15, ➕ proposed);
**Seed** = configurable field in the default seeded form (see spec §2); **Not needed** = covered by
something else or derived.

## Consulta (one per visit)

| # | Section (Google Form) | Label as written | GF type | Options | Req. | Maps to | Notes |
|---|---|---|---|---|---|---|---|
| 1 | (header) | Fecha de atención | Date | — | ✅ | Core ✓ `Consultation.attendedAt` | Set by the system, editable on drafts |
| 2 | (header) | N° de expediente del paciente | Short text | — | — | Core ✓ `Patient.fileNumber` | The system owns numbering now |
| 3 | (header) | Nombre del responsable | Short text | — | ✅ | Core ✓ `Person` (owner) / `QueueEntry.broughtBy` | Captured at arrival, not in the consultation |
| 4 | (header) | Apellido del responsable | Short text | — | ✅ | Core ✓ `Person.lastNames` | |
| 5 | (header) | Correo electrónico del propietario | Short text | — | — | Core ✓ `Person.email` | |
| 6 | Paciente | Nombre del paciente | Short text | — | ✅ | Core ✓ `Patient.name` | |
| 7 | Paciente | Especie | Radio + «Otro» | Canino · Felino · Ave (Especifique especie en "otros") · Conejo · Reptil (Especifique especie en "otros") · Otro: ___ | ✅ | Core ✓ `Patient.species` + `speciesOther` | Enum DOG·CAT·BIRD·RABBIT·OTHER has no REPTILE: reptiles go to OTHER + detail today. Adding `REPTILE` is a small core change (spec Q3b) |
| 8 | Paciente | Sexo | Radio | Macho · Hembra · No especificado | ✅ | Core ✓ `Patient.sex` | |
| 9 | Paciente | Peso del paciente en Kg | Short text | — | ✅ | Core ✓ `Consultation.weightKg` (+ `Patient.weightKg` cache) | Typed number in kg; GF didn't validate |
| 10 | Paciente | Edad | Short text | — | ✅ | Not needed — derived from Core ✓ `Patient.birthDate` (+ `birthDateEstimated`) | Shown as «3 años (aprox.)» |
| 11 | Constantes fisiológicas | Fr. C. | Short text | — | ✅ | Core ✓ `heartRateBpm` | Number, lpm |
| 12 | Constantes fisiológicas | Fr. R. | Short text | — | ✅ | Core ✓ `respiratoryRateRpm` | Number, rpm |
| 13 | Constantes fisiológicas | Temperatura en C° | Short text | — | ✅ | Core ✓ `temperatureC` | Number, °C |
| 14 | Constantes fisiológicas | T.LL.C en segundos | Radio | 1 · 2 · Mayor a 3 | ✅ | Core ✓ `capillaryRefillSec` | **Mismatch:** GF uses buckets, #12 stores seconds as a number. Proposed: keep the number, UI offers quick chips «1», «2», «≥ 3» that fill it (spec Q-R2) |
| 15 | Constantes fisiológicas | Coloración de mucosas | Radio | Rosadas · Rosadas pálidas · Ictéricas · Cianóticas | ✅ | **Seed** select | Options taken as written |
| 16 | Constantes fisiológicas | % de Deshidratación | Radio | < 5 · 5 - 6 · 7 - 8 · 9 - 11 · 11 - 15 | ✅ | **Seed** select | Seeded as written; overlap at 11 and nothing above 15 flagged for the clinic (option labels are editable in the builder) |
| 17 | Motivo | Motivo de visita | Checkboxes | Consulta · Consulta prequirúrgica · Consulta de emergencia · Aplicación de vacunas · Aplicación de antiparasitario | ✅ | Core ✓ `QueueEntry.reasons` (`VisitReason[]`: EMERGENCY, CONSULTATION, VACCINATION, DEWORMING, PRE_SURGICAL, FOLLOW_UP, SURGERY) | Already captured at arrival (a superset of the GF list). Shown and editable on the consultation once it is linked to its visit (spec Q2); not a builder field |
| 18 | Motivo | Breve descripción del motivo de la visita | Long text | — | ✅ | Core ✓ `chiefComplaint` | Already required to close |
| 19 | Exámenes | Exámenes realizados durante la consulta | Checkboxes + «Otro» | Examen general de heces · Raspado de piel (KOH) · Citología · Ultrasonografía (A-FAST) · Ultrasonografía (T-FAST) · No se realizó · Otro: ___ | ✅ | **Seed** multiselect + Otro | «No se realizó» must be **exclusive** (gap G3) |
| 20 | Exámenes | Exámenes (referidos) | Checkboxes + «Otro» | Hemograma · Frotis · Químicas sanguíneas · Cultivo (secreciones varias) · Radiografía · Ultrasonografía · Ecocardiografía · General de orina · Biopsia / CAAF · Test SNAP Parvo/Corona · Test SNAP Moquillo/Adenovirus · Test SNAP FIV/FeLV · Test SNAP Ehrlichia/Anaplasma · No se realizó · Otro: ___ | ✅ | **Seed** multiselect + Otro | Same exclusive «No se realizó»; long list → searchable chips |
| 21 | Exámenes | Resumen de muestras tomadas | Checkboxes + «Otro» | Sangre (tubo morado) · Sangre (Tubo rojo/amarillo) · Heces · Orina · Cultivo · No se realizó · Otro: ___ | — | **Seed** multiselect + Otro | Optional in GF |
| 22 | Outcome | Diagnóstico presuntivo | Long text | — | — | Core ✓ `diagnosis` (SOAP A) | Relabel the core field «Diagnóstico presuntivo» |
| 23 | Outcome | Diagnóstico definitivo | Long text | — | — | **Seed** long text | |
| 24 | Outcome | Tratamiento implementado | Long text | — | — | Core ✓ `plan` (SOAP P) | Relabel «Tratamiento implementado / plan» |
| 25 | Outcome | ¿Paciente requirió referencia? (especificar) | Long text | — | — | **Seed** yes/no + conditional text | Better as Sí/No + «Especifique» shown only on Sí (gap G2) |
| 26 | Outcome | Fecha de seguimiento | Date | — | — | **Seed** date | |
| 27 | Outcome | Agregar fotografías (opcional) | File upload | — | — | **Gap G1** (photo/file field) | GF stores in Drive; we need our own storage |

Notes
- Every vital in the GF is required and typed as short text (no numeric validation). We keep them as
  typed numbers and **never** required (round-1 decision: required fields get filled with junk).
- Requiredness in our seed: only what is already required to close (motivo text, diagnóstico presuntivo,
  tratamiento/plan). Everything else optional; admins can toggle it.

## Datos del paciente (patient level)

Not in the Google Form (it re-asks the patient every visit). From the paper expediente
(`current-expediente-form.md`), the arrival spec and the infographics, seeded as configurable:

| Label (es-SV) | Type | Options | Source |
|---|---|---|---|
| Estado reproductivo | select | Entero · Castrado/Esterilizada · Desconocido | paper form |
| Color | short text | — | paper form |
| Comportamiento / manejo | multiselect | Precaución · Nervioso · Amistoso · No amistoso · No alimentar · Entrenado · Con discapacidad | infographic (grupo 9, behaviour collars) — replaces free-text «Temperamento» |
| Requiere bozal | boolean | Sí · No | infographic (grupo 9) |
| Necesidades especiales | long text | — | infographic (grupo 9) |
| Observaciones | long text | — | paper form |

Alergias proposed as **core** (alert banner). Vaccination and deworming history are **repeated groups**
(gap G4), not fields.

## Infographics (8 files) — what they add

All eight are one-page, client-facing posters about **how a visit works** (CEM113 2025). None contains
clinical scales, vital-sign ranges, body-condition or pain scales, or vaccine schedules. Relevant:

- **Visit flow**: recepción (toma de datos, turno) → llamado → consulta (peso, evaluación clínica,
  diagnóstico presuntivo, tratamiento y exámenes) → pago en colecturía → aplicación / toma de muestras →
  receta o cartilla de vacunación → próxima cita / seguimiento. Matches our queue + consultation split.
- **Visit types**: consulta, plan profiláctico (vacunación y desparasitación), seguimiento, cirugía
  (evaluación prequirúrgica → muestras → lectura de resultados → procedimiento). Already in
  `VisitReason`.
- **Behaviour collars** (grupo 9): the handling list above. Shown as text + icon, never colour alone;
  their colours are not clinical alerts under our design rules.
- **Terms** to keep in labels: motivo de consulta, evaluación clínica, diagnóstico presuntivo, receta,
  exámenes complementarios, toma de muestras, laboratorio de referencia, próxima cita, seguimiento,
  referido, cartilla de vacunación.
- **Outside the builder** (future modules, not fields): payment order / colecturía status gating
  treatment, medications applied vs. home prescription (receta), external-lab orders with results later,
  student team per visit, surgery as linked visits, vaccination card.

## Gaps vs our v1 field types

| Id | What the material needs | v1 today | Proposal |
|---|---|---|---|
| G1 | Photo / file upload («Agregar fotografías») | not supported | v1.1 `photo` type (attachments table + object storage); needs storage decision (spec Q9) |
| G2 | Show a field only for some answers (referencia → especificar) | not supported | v1: «Sí/No + detalle» pattern as a built-in option of `boolean` (`detailWhen: true`). General conditional visibility stays v2 |
| G3 | Exclusive option in a multiselect («No se realizó») | not supported | v1: option flag `exclusive: true` (selecting it clears the others and vice versa) |
| G4 | Repeated groups (vaccines, deworming: date, product, weight, booster) | not supported | v2 as real tables (not builder fields) |
| G5 | Bucket choice for a numeric vital (T.LL.C) | number only | Quick-pick chips on the number input; no new type |
| G6 | Per-species fields / ranges | not supported | v2: per-field «Solo para especies…» filter; normal ranges by species as reference text (help text) in v1 |
| G7 | Grids (Google Forms grid questions) | not used by this form | Not needed |
