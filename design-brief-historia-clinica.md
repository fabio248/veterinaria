# Design Brief — Historia Clínica Veterinaria
### Clínica Veterinaria Asistencial, Universidad de El Salvador (UES)

---

## 1. Context

The UES teaching clinic currently records patient encounters in a Google Form that writes to a single flat spreadsheet (181 records, 29 columns, Feb–Jul 2026). Records are filled in by ~48 different veterinary students and staff.

The clinic's real-world flow is:

1. **Waiting line (intake).** A staff member takes minimal information as owners arrive: owner name, pet name, species. Patients are then seen in order of arrival.
2. **Consultation.** The attending student performs an *anamnesis* (veterinary medical history taking) and physical exam, reaches a diagnosis, prescribes treatment, and sets a follow-up date.

We are replacing the form with a proper medical records system.

### Constraints (non-negotiable)

| Constraint | Implication |
|---|---|
| **Spanish-only UI** | Every label, button, placeholder, error, and empty state in Spanish (El Salvador). No English strings anywhere in the interface. |
| **Arco Design (Mobile)** | UI built on `@arco-design/mobile-react`. All colors and spacing come from Arco tokens — see `arco-design-implementation.md` for the component mapping, token list, and setup. |
| **Mobile-first** | Phones are the primary data entry device, used standing up, one-handed, sometimes with an animal in the other hand. Design mobile first; desktop is the adaptation, not the reverse. |
| **Low-resource / offline-capable** | Unreliable connectivity. The app must accept input offline and sync later. Never block on the network. Never lose a partially filled encounter. |
| **Teaching clinic** | Students record; supervising veterinarians review and sign off. Roles and attribution are part of the data model, not an afterthought. |

---

## 2. What's wrong with the current system

These are the concrete failures the design must solve. Each is evidenced in the existing data.

### 2.1 A pet's history cannot be reconstructed

This is the central failure. The file number (`N° de expediente`) is missing in 44 of 181 records, and where present the format varies wildly: `C-1602-01`, `C190201`, `C260203`, `AH0153`, `BH0046`, `Q1602-01`. The ID `AH0153` appears on 7 different rows — it appears to identify an owner or household, not a patient.

Owners are identified only by loose name strings (`Sonia` vs. `Sonia Magdalena`; `Ayala` vs. `Ayala de Rodríguez`). Pet names collide constantly (`Luna` × 6, `Lola` × 4, `Mari` × 4).

**Consequence:** a returning patient is a brand-new row. There is no longitudinal record. This defeats the entire purpose of a medical history.

### 2.2 Free text where structured data belongs

- Weight: `5.6` and `5.6 kg` and `<1 kg` in the same column
- Heart rate: `120` and `120 lpm`
- "Not performed" appears as: `No se realizó`, `No se realizaron`, `No se realizó,`, `-`, `N/A`, `No`, `Ninguno`
- A date recorded as `20/04/0026`

### 2.3 Age is stored, not birth date

Recorded as `2 años`, `4 meses`, `4 días`. This is correct on the day of entry and wrong forever after. Store **date of birth** (with an "approximate" flag for rescues) and compute age at display time.

### 2.4 The anamnesis is one free-text line

`Breve descripción del motivo de la visita` is the entire subjective history. A real anamnesis is structured, and the unstructured version means the next clinician cannot see what was already asked.

### 2.5 Physical exam is only six vitals

The form captures HR, RR, temperature, CRT, mucous membrane color, and % dehydration — all filled 100% of the time, so the vets are disciplined about this. But a physical exam covers systems, and none of that is recorded.

### 2.6 Missing fields the clinic needs

No breed, no spay/neuter status, **no phone number** (only email, empty in 38% of records), no vaccine record with product/lot/expiry/next-due, no deworming record, no allergies, no chronic conditions, no body condition score, no microchip.

### 2.7 Follow-up is a dead end

138 records have a `Fecha de seguimiento`. Nothing anywhere records whether the follow-up happened.

### 2.8 Emergencies are invisible in the queue

Record `C-1602-05`: a 4-day-old kitten, 172 bpm, 35.4 °C, CRT 2 s, pale mucous membranes, 7–8% dehydration, aspiration pneumonia. That animal should not have been waiting in arrival order. **The intake screen must surface triage risk.**

---

## 3. Data model

Four levels, replacing the single flat row:

```
Propietario  (owner)
  └── Paciente  (pet)
        ├── Registros longitudinales   ← live on the PET
        │     ├── Vacunas
        │     ├── Desparasitaciones
        │     ├── Curva de peso
        │     ├── Condiciones crónicas
        │     └── Alergias
        └── Consulta  (encounter, SOAP)
              ├── S — Anamnesis
              ├── O — Signos vitales + Examen físico + Laboratorio
              ├── A — Diagnóstico presuntivo / definitivo
              └── P — Tratamiento, referencia, seguimiento
```

The critical distinction: **longitudinal records belong to the pet, not the visit.** A vaccine given today must be visible at every future visit without opening past encounters.

### 3.1 Propietario

| Field | Type | Notes |
|---|---|---|
| `id` | UUID | Internal, never shown |
| `nombres`, `apellidos` | text, required | |
| `telefono` | text, **required** | Primary contact. Currently absent entirely. |
| `telefono_alterno` | text | |
| `correo` | email, optional | |
| `documento_identidad` | text, optional | DUI — useful for deduplication |
| `direccion` | text | |

### 3.2 Paciente

| Field | Type | Notes |
|---|---|---|
| `numero_expediente` | text, auto-generated, unique | System-issued. Never hand-typed. |
| `propietario_id` | FK, required | A pet may have a secondary contact |
| `nombre` | text, required | |
| `especie` | enum, required | Canino, Felino, Ave / Psitácido, Conejo, Roedor, Otro — data shows 115 canine, 61 feline, plus psittacines, rabbit, rodent. Note `Psitascido` / `Psitácido` inconsistency. |
| `raza` | text w/ suggestions | Suggestions filtered by species |
| `sexo` | enum, required | Hembra, Macho |
| `esterilizado` | enum | Sí, No, Desconocido |
| `fecha_nacimiento` | date + `es_aproximada` bool | Replaces free-text age |
| `microchip` | text, optional | |
| `color_señas` | text | Identifying marks |
| `alergias` | list | Surfaced as a persistent banner |
| `condiciones_cronicas` | list | Surfaced as a persistent banner |
| `fallecido` | bool + date | |

### 3.3 Consulta (encounter)

**Header**
`fecha_hora`, `motivo_visita` (multi-select, see below), `atendido_por_id`, `estado`

Encounter states: `En espera` → `En atención` → `Cerrada`.

Every encounter records who attended it (`atendido_por_id`). The existing data shows 48 distinct student/staff accounts, so attribution matters — but in this version there is no supervisor field and no review or sign-off step. A closed encounter remains editable by its author.

**Motivo de visita** — keep the existing multi-select, which the vets already use well:
Consulta · Consulta de emergencia · Consulta prequirúrgica · Aplicación de vacunas · Aplicación de antiparasitario · Control / Seguimiento · Cirugía · Eutanasia

**S — Anamnesis**

- `motivo_principal` (chief complaint, free text, required)
- `tiempo_evolucion` (duration + unit)
- `apetito`: Normal / Aumentado / Disminuido / Ausente
- `consumo_agua`: Normal / Aumentado / Disminuido
- `vomito`: No / Sí → frequency, appearance
- `diarrea`: No / Sí → frequency, appearance
- `micción`: Normal / Anormal → describe
- `defecación`: Normal / Anormal → describe
- `cambio_comportamiento`: No / Sí → describe
- `alimentacion` (diet: commercial / homemade / mixed + detail)
- `entorno`: Interior / Exterior / Mixto
- `contacto_otros_animales`: Sí / No
- `tratamiento_previo_en_casa` (owner-administered meds before arriving — clinically important and currently invisible)
- `notas_adicionales`

**O — Signos vitales** (carry all six over; they are used 100% of the time)

| Field | Input | Validation |
|---|---|---|
| `peso_kg` | decimal, unit fixed in UI | Plot against weight curve; flag >10% change |
| `frecuencia_cardiaca` | integer, "lpm" as suffix label | Flag outside species-appropriate range |
| `frecuencia_respiratoria` | integer, "rpm" suffix | Flag outside range |
| `temperatura_c` | decimal, "°C" suffix | Flag <37.5 or >39.5 |
| `tllc_segundos` | enum: `< 1`, `1–2`, `2–3`, `> 3` | `> 3` = alert |
| `coloracion_mucosas` | enum: Rosadas, Rosadas pálidas, Pálidas, Ictéricas, Cianóticas, Congestivas | Data shows 71 of 181 "Rosadas pálidas" — worth reviewing whether the option set is being used precisely |
| `porcentaje_deshidratacion` | enum: `< 5`, `5–6`, `7–8`, `9–11`, `> 12` | ≥ 7 = alert |
| `condicion_corporal` | 1–9 scale, visual selector | New — standard BCS |

**O — Examen físico por sistemas** *(new)*

Each system gets a three-state control — **Normal / Anormal / No evaluado** — where "Anormal" reveals a note field. Default to nothing selected; do not pre-fill "Normal," which encourages false records.

Systems: Piel y anexos · Ojos · Oídos · Cavidad oral y dientes · Linfonodos · Cardiovascular · Respiratorio · Digestivo / Abdomen · Urogenital · Musculoesquelético · Nervioso

**O — Laboratorio**

- `examenes_en_clinica` (multi-select): Examen general de heces · Raspado de piel (KOH) · Citología · Otoscopía · Prueba rápida · Otro
- `examenes_referidos` (multi-select): Hemograma · Frotis · Químicas sanguíneas · Creatinina · Glucosa · Bilirrubina total · Fosfatasa alcalina · Ultrasonografía · Radiografía · Cultivo · Otro
- `muestras_tomadas` (multi-select): Sangre (tubo morado) · Sangre (tubo rojo/amarillo) · Heces · Orina · Piel · Cultivo · Otro
- `resultados` (text + file attachments)

**A — Diagnóstico**

- `diagnostico_presuntivo` (required to close encounter)
- `diagnostico_definitivo` (may be filled later, after lab results return)
- Both should offer autocomplete from prior entries — the data shows repeated terms (`Parasitosis`, `Plan profiláctico`, `Afección renal`, `Deficiencias nutricionales + presencia de ectoparásitos`), currently re-typed with spelling drift (`Plan profiláctico` / `Plan profilactico`).

**P — Plan**

- `tratamiento`: structured line items — **medication (from catalog, see 3.5)**, dose, route, frequency, duration. The current free text (`Albendazol 0.07 ml por 3 días`, `Vacuna múltiple 1ml\nAlbendazol 1ml`) already contains this structure; capture it properly so it can generate an owner-facing instruction sheet.
- `requiere_referencia`: No / Sí → destination + reason (currently 51 distinct spellings of essentially "no")
- `fecha_seguimiento` + `motivo_seguimiento`
- `seguimiento_estado`: Pendiente / Realizado / No asistió / Cancelado — **closes the loop that is currently open**
- `indicaciones_para_propietario` (plain-language, shareable)
- `fotografias` (attachments; currently Drive links, 35 of 181 records)

### 3.4 Vacunas & Desparasitaciones (pet-level)

`producto_id` (FK to catalog), `lote`, `fecha_aplicacion`, `fecha_vencimiento`, `proxima_dosis`, `aplicado_por`.
`proxima_dosis` drives reminders and shows as a due/overdue badge on the pet header.

### 3.5 Catálogo de vacunas y medicamentos

A shared, reusable list of products — **not** an inventory system. There is no stock count, no quantity on hand, no decrementing when a product is dispensed. The catalog exists so that the same vaccine isn't typed forty different ways.

**Entity: `producto`**

| Field | Type | Notes |
|---|---|---|
| `id` | UUID | |
| `nombre_comercial` | text, required | e.g. "Vacuna Múltiple" |
| `principio_activo` | text | e.g. "Albendazol" |
| `tipo` | enum, required | Vacuna · Antiparasitario · Antibiótico · Antiinflamatorio · Analgésico · Otro |
| `presentacion` | text | e.g. "Frasco 10 ml" |
| `via_administracion_default` | enum | Oral · SC · IM · IV · Tópica · Ótica · Oftálmica |
| `dosis_sugerida` | text | Free text — a suggestion, always overridable at point of use |
| `especies_aplicables` | multi-select | Filters the selector by patient species |
| `intervalo_refuerzo_dias` | integer, vaccines only | Auto-computes `proxima_dosis` |
| `activo` | bool | Soft-retire discontinued products; never hard-delete, since past encounters reference them |

**Interaction requirement — this is the part that determines whether the catalog gets used or bypassed:**

The product field is a **searchable selector with inline creation**. The vet types; matches filter as they type; if nothing matches, the last row of the dropdown is `+ Crear "<lo que escribió>"`. Tapping it opens a compact sheet with `nombre_comercial` and `tipo` pre-filled from what was typed — those two are the only required fields. Everything else can be completed later.

Creating a product must take under ten seconds and must never navigate away from the encounter in progress. If adding a new product means leaving the consultation and losing your place, staff will type into a free-text box instead and the catalog will rot — which is exactly the failure mode the current spreadsheet demonstrates.

Seed the catalog from products already present in the existing records (`Vacuna múltiple`, `Vacuna quíntuple`, `Vacuna antirrábica`, `Albendazol`, `Pipeta`, `Ectoparasiticidas`, `Simeticona`) so it isn't empty on day one.

---

## 4. Screens

### 4.1 Cola de espera (waiting queue) — home screen

The first thing staff see. Live list of today's patients in arrival order.

Each row: pet name · species icon · owner surname · wait time · reason · **triage badge**.

**Triage.** Intake captures a simple three-level assessment — `Verde` (routine) / `Amarillo` (attention) / `Rojo` (emergency). Red patients pin to the top of the queue with a visible reason. Any of the following auto-suggests escalation: dehydration ≥ 7%, CRT > 3 s, pale/icteric/cyanotic mucous membranes, temperature outside 37.0–40.0 °C, age < 8 weeks, reason = "Consulta de emergencia".

Actions per row: `Iniciar atención`, view pet, move position.

### 4.2 Registro de llegada (intake) — target: under 60 seconds

Search-first: type an owner surname or pet name → matches appear → tap to attach. Only if there's no match do you create a new owner/pet. **This is the mechanism that fixes the identity problem**, so it must be faster than creating a new record, not slower.

New-patient intake asks the minimum: owner name, phone, pet name, species, sex, reason for visit. Everything else is deferrable to the consultation.

### 4.3 Expediente del paciente (pet record)

The screen a vet opens before touching the animal.

- **Header, always visible:** photo, name, species/breed, sex + spay status, age (computed), current weight, expediente number
- **Alert banners:** allergies, chronic conditions, overdue vaccines — red/amber, above everything else
- **Tabs:** `Resumen` · `Consultas` · `Vacunas` · `Exámenes` · `Peso`
- **Resumen** shows: last visit date + diagnosis, active treatments, next vaccine due, pending follow-ups
- **Peso** shows the weight curve — a chart the current spreadsheet makes impossible

### 4.4 Consulta (the encounter form)

The most-used screen. Mobile-first, top to bottom.

**Structure:** SOAP as four collapsible sections, plus a header. Show one section expanded at a time on mobile; a sticky progress indicator shows S · O · A · P.

**Critical behaviors:**

- **Autosave on every field change, locally.** A student must be able to lose signal, close the app, and return without losing anything.
- **Vitals get a dedicated fast-entry block** — large numeric inputs, units as fixed suffix labels, enum values as tappable chips rather than dropdowns. This is entered while handling the animal, so target thumb-reachable controls and minimum taps.
- **Out-of-range values are flagged inline, never blocked.** Show the reference range for the species; the clinician decides.
- **Reuse from last visit** where sensible — diet, environment, chronic conditions prefill from the previous encounter with a clear "sin cambios desde la última consulta" affordance.
- Closing requires: reason for visit, all six vitals, presumptive diagnosis, and plan. Everything else can be blank.

### 4.5 Catálogo (product management)

A simple searchable list of vaccines and medications with add/edit. Low-traffic screen — most products will be created inline from the encounter form (see 3.5). This screen exists for cleanup: correcting a hastily created entry, filling in the fields that were skipped, and retiring discontinued products.

Group by `tipo`. Show which products are unused so duplicates created in a hurry can be merged.

---

## 5. Offline behavior

- **Local-first storage.** Every write goes to local storage immediately; sync is a background process.
- **Persistent sync indicator** in the header: `Sincronizado` / `N cambios pendientes` / `Sin conexión`. Never a blocking modal.
- **Reads work offline** for: today's queue, and the full record of any patient in today's queue (pre-fetched at intake).
- **Conflict handling:** encounters are owned by one author in practice, so last-write-wins is acceptable — but never silently discard. Keep the losing version retrievable.
- **Assume a shared device.** Sessions should be quick to switch between students, and every record must carry its author.

---

## 6. Design principles

1. **Speed of entry beats completeness of entry.** A record that is 70% filled and actually completed beats a perfect form that gets abandoned. Required fields: six vitals, reason, presumptive diagnosis, plan. Nothing else.
2. **Never lose data.** Offline, backgrounded, battery-dead — the encounter survives.
3. **Structure what repeats, free-text what doesn't.** Enums and chips for known values; open text for clinical narrative.
4. **Continuity is the product.** Every screen should make the pet's history visible. If a vet has to hunt for the last visit, the redesign has failed.
5. **Alert, don't obstruct.** Flag abnormal values; never prevent a clinician from recording what they observed.
6. **Thumb-sized targets.** Minimum 44 px touch targets; primary actions in the lower third of the screen.
7. **Spanish throughout, in the register the clinic already uses.** Reuse their existing vocabulary — `expediente`, `anamnesis`, `T.LL.C.`, `Fr. C.`, `Fr. R.` — rather than inventing new terms.

---

## 7. Explicitly out of scope (v1)

Named here so the design doesn't quietly accommodate them, and so it doesn't foreclose them either.

| Not building | Note |
|---|---|
| **Supervisor review / sign-off** | Encounters record who attended them, but there is no supervisor field, review queue, or signature step. |
| **Owner-facing portal** | Owners cannot log in or view their pet's record. Worth doing later — so keep owner-visible content (diagnosis, treatment, `indicaciones_para_propietario`) cleanly separable from internal clinical notes. |
| **Inventory / stock control** | The product catalog (3.5) is a naming aid only. Dispensing does not decrement anything. |
| **Billing, fees, invoicing** | No financial data anywhere in the system. |
| **Migration of the 181 legacy records** | The new system starts empty. The old spreadsheet remains available for historical reference. |

## 8. Resolved decisions

**`N° de expediente` is system-generated.** The existing prefixes (`C`, `AH`, `BH`, `EH`, `Q`) are undocumented and inconsistently applied, so we are not reverse-engineering them. Design a new scheme with these properties:

- **One per pet**, never per owner — a household with three animals gets three numbers
- Assigned automatically at pet creation; never hand-typed, never editable
- Short enough to read aloud over the phone and write on a paper form
- Suggested format: `especie-letter + year + sequence` → `C-26-0147` (canino, 2026, 147th patient of the year). Displayed with separators, stored without.
- Show it prominently in the pet record header — staff will need to reference it verbally and on paper
