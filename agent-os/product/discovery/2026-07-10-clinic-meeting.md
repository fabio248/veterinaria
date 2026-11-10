# Discovery — Clínica Veterinaria UES (2026-07-10)

Kickoff meeting with the clinic coordinator. Source: meeting transcript (Spanish).
Domain terms kept in Spanish on purpose — they are the clinic's vocabulary.

## Client & context

- **Clínica Veterinaria de Pequeñas Especies**, a *dependency of the Departamento de
  Medicina Veterinaria* (UES) — not a standalone unit. Any formal document must say
  "departamento", since the department administers the clinic.
- Academic tutor / signer: **Ing. Marvin del Rosario Ortiz Moral**, subcoordinadora de
  proyección social.
- Engagement is *servicio social* (500 h), team of 3.
- Origin: a similar system built for **Dr. Saúl Medina** (private vet, Zacatecoluca) was
  shown to the clinic and became the reference for this project.

### Failed predecessors (why this must stay small and shippable)

| Attempt | Outcome |
|---|---|
| **DTI** (UES IT division) system | Too basic — name, age, weight only. Years in progress, never delivered. |
| Earlier Ing. y Arquitectura thesis system | Well built but *too big*; something didn't hold up and it was never put into production. |

Current state: **paper records** — see
[`current-expediente-form.md`](./current-expediente-form.md) for the live form's fields.
They recently started entering data into a Google Form — transcribed in
[`current-google-form.md`](./current-google-form.md) — and are backfilling the year's
backlog into it.

## Service model — the scope correction

Two large service areas, and **both must be in scope**:

1. **Consulta externa** — clinical cases, diagnosis, treatment.
2. **Quirófano / cirugía** — soft tissue only; **no orthopedics or traumatology**.
   Surgeries are either **electiva** (owner's choice — esterilización, castración; patient
   apparently healthy) or **patológica** (tumor or disease requiring surgery).

The draft letter described only the clinical side. Surgery is the clinic's *strongest*
area and was omitted — it has to be named explicitly.

### Naming constraints (deliberate, not cosmetic)

- **"Mascotas no convencionales" stays generic.** Do not enumerate species (turtles,
  iguanas, parrots). Listing them normalizes keeping regulated wildlife, and the clinic
  won't be seen promoting it. At most, mention rabbits. Wildlife/exotics are seen only on
  the days the specialized docente is present.
- **Vaccines stay generic in formal documents** ("vacuna múltiple", "antirrábica") —
  supply varies and they currently have no rabies vaccine. Detailed vaccine breakdown
  belongs *inside the system's records*, where it can change freely.

## Product requirements

The system is **clinic administration from patient arrival to discharge**.

### Core

- **Digital expediente replacing paper.** The #1 complaint is wait time, and it's mostly
  spent *looking for the physical file*.
- **Expediente numbering** — they have none today; the system must own it.
- **Responsable, not propietario/tutor.** Often a third party brings the animal, not the
  owner. Capture **DUI** as the stable identifier.
- **Patient name collisions are a real problem** — many "Chelita", "Canela", "Domi".
  Needs owner-linked disambiguation (they floated a "surname"). Open design question they
  explicitly asked us to solve.
- **Visit record:** fecha de atención, nº expediente, responsable, especie/raza/sexo/
  edad/peso, plus **evaluación física / constantes fisiológicas** (vital signs, coloración
  de mucosas) filled by whoever examines — student, pasante, or docente.

### Motivo de consulta → doubles as triage

Current motivo categories, which they already use as a paper triage (color cards handed
out at entry to route people fast):

- Consulta externa (any illness/condition)
- Prequirúrgica (electiva or patológica)
- Emergencia (atropellamiento, mordida, …)
- Vacunación / plan profiláctico y antiparasitario (fast lane — shouldn't queue behind
  consultations)

### Records & documents

- Medical history per patient; treatment list; surgical interventions section.
- **PDF generation** of the clinical record sheet.
- **Upload of exam results** (blood work, etc.).
- Products/inventory — desirable later, not core.
- Stats/reports by species (mostly dogs and cats; cats rising) — an epidemiology colleague
  is already running surveys that this would feed.

### Communication

- **Send results and indications to the responsable via email *and* WhatsApp** — "one of
  the two will land". Many owners are elderly with no email.
- The clinic has **no phone and no institutional email**; they use a personal address and
  a WhatsApp channel advertised via QR (Facebook Messenger is saturated with questions).

### Access & UX — the adoption risk

- **Mobile-first web app.** Students must fill the record on a phone, at the point of care.
- Users: students in *servicio social* / pasantía (~120), supervising docentes, coordination.
  Rotations by specialty. Each student gets credentials for their term.
- **Getting people to write is the hardest part.** Records are routinely left blank and
  filled in later, or never. Low-friction entry is a product requirement, not polish —
  they've seen private clinics use **speech-to-text capture** of what the owner says.

## Logistics

- **The clinic only operates Mondays and Thursdays**, mornings busiest. Site visit should
  be a Monday. A visit was requested and welcomed.
- Cycle starts July 27 (veterinaria); engineering starts in August.
- Post-COVID and competition (Chivo Pet) reduced traffic. Consulta costs **$1**. No
  imaging, no on-site lab — surgery is the differentiator.

### She will send

- Current paper registros (consulta externa **and** quirófano), recently revised.
- The Google Form and the data already captured / species stats.
- Student-made infographics of the patient flow (arrival → discharge).

### We owe

- Refined formalization letter: add the quirófano area, generalize vaccines and
  non-conventional pets, add email/WhatsApp result delivery, department =
  Medicina Veterinaria, coordinator titled generally (not "sección diagnóstica"),
  address/phone/email, membrete, signature line, dated 10 July.

## Open questions

- **Quirófano requirements were never gathered** — no conversation with the surgery area
  yet. She offers full access and considers it their strongest, best-organized area.
  Biggest gap in current understanding.
- Patient identification scheme (name collisions + rotating responsable).
- Whether prequirúrgica consultations should auto-derive a quirófano record.
