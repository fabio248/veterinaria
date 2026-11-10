# Current Google Form — consulta externa (as of 2026-08-10)

Transcription of the clinic's live Google Form, their interim digitization of the paper
expediente ([`current-expediente-form.md`](./current-expediente-form.md)). Captured from
screenshots of the form editor.

**Requiredness below is what the Google Form enforces today.** Per Gustavo: in the new
system these are *fields of interest*, not a required set — only a small subset should be
mandatory. Which subset is an open decision (see bottom).

## Fields

### Visit header

| Field | Type | Req. | Notes |
|---|---|---|---|
| Fecha de atención | Date | ✅ | |
| N° de expediente del paciente | Short text | — | Free text; no numbering scheme behind it |
| Nombre del responsable | Short text | ✅ | |
| Apellido del responsable | Short text | ✅ | Split name — the paper form has one combined field |
| Correo electrónico del propietario | Short text | — | Label says *propietario*, the two above say *responsable* |

### Patient

| Field | Type | Req. | Options / notes |
|---|---|---|---|
| Nombre del paciente | Short text | ✅ | |
| Especie | Radio | ✅ | Canino · Felino · Ave *(especifique en "otros")* · Conejo · Reptil *(especifique en "otros")* · Otro: ___ |
| Sexo | Radio | ✅ | Macho · Hembra · No especificado |
| Peso del paciente en Kg | Short text | ✅ | Not numeric-validated |
| Edad | Short text | ✅ | Free text — no birth date field at all |

### Constantes fisiológicas

Section header ("Descripción (opcional)"), then:

| Field | Type | Req. | Options / notes |
|---|---|---|---|
| Fr. C. | Short text | ✅ | Frecuencia cardíaca |
| Fr. R. | Short text | ✅ | Frecuencia respiratoria |
| Temperatura en C° | Short text | ✅ | |
| T.LL.C en segundos | Radio | ✅ | 1 · 2 · Mayor a 3 |
| Coloración de mucosas | Radio | ✅ | Rosadas · Rosadas pálidas · Ictéricas · Cianóticas |
| % de Deshidratación | Radio | ✅ | < 5 · 5-6 · 7-8 · 9-11 · 11-15 |

### Motivo

| Field | Type | Req. | Options / notes |
|---|---|---|---|
| Motivo de visita | **Checkbox (multi)** | ✅ | Consulta · Consulta prequirúrgica · Consulta de emergencia · Aplicación de vacunas · Aplicación de antiparasitario |
| Breve descripción del motivo de la visita | Long text | ✅ | |

### Exámenes

| Field | Type | Req. | Options |
|---|---|---|---|
| Exámenes realizados durante la consulta | Checkbox | ✅ | Examen general de heces · Raspado de piel (KOH) · Citología · Ultrasonografía (A-FAST) · Ultrasonografía (T-FAST) · No se realizó · Otro: ___ |
| Exámenes (referidos) | Checkbox | ✅ | Hemograma · Frotis · Químicas sanguíneas · Cultivo (secreciones varias) · Radiografía · Ultrasonografía · Ecocardiografía · General de orina · Biopsia / CAAF · Test SNAP Parvo/Corona · Test SNAP Moquillo/Adenovirus · Test SNAP FIV/FeLV · Test SNAP Ehrlichia/Anaplasma · No se realizó · Otro: ___ |
| Resumen de muestras tomadas | Checkbox | — | Sangre (tubo morado) · Sangre (tubo rojo/amarillo) · Heces · Orina · Cultivo · No se realizó · Otro: ___ |

"Realizados durante la consulta" = done in-house; "referidos" = sent out (the clinic has no
lab or imaging on site).

### Outcome

| Field | Type | Req. |
|---|---|---|
| Diagnóstico presuntivo | Long text | — |
| Diagnóstico definitivo | Long text | — |
| Tratamiento implementado | Long text | — |
| ¿Paciente requirió referencia? (especificar) | Long text | — |
| Fecha de seguimiento | Date | — |
| Agregar fotografías (opcional) | File upload | — | Lands in a Google Drive folder |

## What this tells us

1. **This form is the real requirements document** — it's what the clinic converged on
   after the meeting, and it's richer than the paper sheet in exams/diagnosis and poorer
   in patient identity.

2. **It's visit-shaped, not patient-shaped.** Every submission re-enters the owner and
   patient from scratch; there is no patient record to attach a visit to. That's the
   central thing our system changes, and it's why `N° de expediente` is optional free text.

3. **Requiredness is inverted from what matters.** Vitals are all mandatory (the meeting
   said students routinely skip them — mandatory fields in a Google Form get filled with
   junk), while diagnóstico, tratamiento and expediente number are optional. Gustavo's
   note stands: keep the required set small in our version.

4. **No phone number anywhere**, and only an email. WhatsApp delivery of results — an
   explicit requirement from the meeting — is impossible with this data.

5. **`Motivo de visita` is multi-select**, so it can't be used directly as a triage
   category. Either one primary motivo + secondary flags, or triage becomes its own field.

6. **`% de Deshidratación` buckets overlap at 11** (`9-11` and `11-15`) and leave a gap
   above 15. Worth fixing when we port the option list — check with the clinic first,
   these may be a standard scale they read off a chart.

7. **Species handling is inconsistent** — Ave and Reptil tell you to type the species into
   "Otro", which is a different question. Needs a species + subspecies/detail pair.

### Dropped vs. the paper form

Present on paper, absent here: **raza, color, estado reproductivo, fecha de nacimiento,
temperamento, dirección, teléfono, alergias**, and the whole **profilaxis history**
(vaccination and deparasitation grids). Alergias and the vaccination history are the ones
that shouldn't stay dropped — both are clinically load-bearing.

### Open decisions

- Which fields are genuinely required at save time vs. completable later. Records get
  started at the point of care and finished afterwards, so the system likely needs a
  **draft state** rather than a hard required/optional split.
- Whether `responsable` (who brought the animal, per visit) and `propietario` (who owns it)
  are two separate entities. The form uses both names for one thing; the meeting treated
  them as distinct.
