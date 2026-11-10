# Current paper expediente (as of 2026-07-24)

Transcription of the clinic's live paper form. Photos:
[`reference/expediente-p1-datos-profilaxis.jpg`](./reference/expediente-p1-datos-profilaxis.jpg),
[`reference/expediente-p2-historia-clinica.jpg`](./reference/expediente-p2-historia-clinica.jpg).

This is the format the system has to replace — field names below are the clinic's own
and should survive into the schema and the UI labels.

Header: **Clínica de Especies Menores — Universidad de El Salvador**, with UES seal.
Top-right: **N° Expediente** (handwritten; no scheme behind it — see the meeting notes).

## Page 1 — Datos del paciente + Registro profilaxis

The sheet is titled **"Datos del paciente canino"** — species-specific, so felines and
non-conventional patients have no matching form today.

### Owner block

| Field | Notes |
|---|---|
| Nombre del propietario | Meeting: should become **responsable**; DUI needed as identifier |
| Dirección | |
| E-mail | |
| Teléfono celular | Drives WhatsApp delivery of results |

### Patient block

| Field | Notes |
|---|---|
| Nombre del paciente | Heavy name collisions — needs owner-linked disambiguation |
| Temperamento | Free text |
| Especie | |
| Sexo | |
| Estado reproductivo | Entero / castrado — relevant to elective surgery |
| Color | |
| Fecha de nacimiento | |
| Edad | Redundant with birth date; derive instead of storing |
| Raza | |

### Registro profilaxis — Vacunación

A grid of vaccine types, each with **Aplicación** and **Refuerzo** date columns, repeated
over several rows (one row per dose over the patient's life):

- Parvovirus
- Múltiple (appears twice on the sheet — likely a print artifact)
- Rabia
- Otras vacunas

Model this as **rows of vaccine applications** (type, application date, booster date),
not fixed columns — the meeting was explicit that the vaccine catalog changes with
whatever they can stock.

### Registro profilaxis — Desparacitación

| Interna | Externa |
|---|---|
| Aplicación, Producto, Peso, Refuerzo | Aplicación, Refuerzo |

Multiple rows. Note **Peso** is captured per deparasitation event (dosing depends on it).

### Tail

- **Observaciones** (free text)
- **Alergias** (free text) — should be a first-class, always-visible patient flag, not a
  line at the bottom of a page.

## Page 2 — Historia clínica

Repeating visit blocks, three per page. Each block:

**Vitals line:** Fecha · Peso · T° · TLLC · CC · FC · FR

| Abbrev | Meaning |
|---|---|
| T° | Temperatura |
| TLLC | Tiempo de llenado capilar |
| CC | Condición corporal |
| FC | Frecuencia cardíaca |
| FR | Frecuencia respiratoria |

Then, per visit:

- **(unlabeled ruled block)** — the clinical note / findings, ~7 lines
- **Tratamiento** — ~4 lines
- **Seguimiento** — 1 line

The physical exam fields discussed in the meeting (coloración de mucosas, the rest of the
constantes fisiológicas) are **not on this sheet** — they live on the separate registro
forms she offered to send. Worth reconciling before finalizing the visit schema.

## Implications for the data model

1. **Patient ↔ owner is not 1:1 in practice** — whoever brings the animal ("responsable")
   may differ per visit; the form only has one owner slot.
2. **The form is canine-only.** Species-specific vaccine schedules mean the profilaxis
   grid must be data-driven, not a hardcoded canine layout.
3. **Vitals are a fixed, small set** (weight, T°, TLLC, CC, FC, FR) — good candidates for
   typed columns on the visit, with a free-text note beside them.
4. **Nothing here records the motivo de consulta or triage category** — that classification
   exists only on the physical triage cards. It has to be added.
5. **No surgery fields at all.** Quirófano has its own separate registro, not yet gathered.
