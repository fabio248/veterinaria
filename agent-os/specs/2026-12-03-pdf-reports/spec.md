# Printable PDF reports — plan (2026-12-03)

Branch `feat/pdf-reports`, stacked on `feat/expediente-form-builder` (fc219c5). Language rule as in the other specs:
code and docs in English, every user-facing string in Spanish (es-SV) from `src/i18n/es/reports.ts`.

> Gustavo: "export printable PDF reports for the expediente and the bitácora, and other information worth having as
> PDF reports; take planilla-sv as the example of good-looking PDF reports."

New dependency (approved): `@react-pdf/renderer` ^4 (same major as planilla-sv). Nothing else.

## 1. Reports

| # | Report | Where the button lives | Who may export (server-side) | Status |
|---|---|---|---|---|
| A | **Expediente del paciente** | Expediente (`/pacientes/[id]`), header actions: «Descargar expediente (PDF)» | `patients:read`; the clinical history only with `consultations:read` too (same as the screen: recepción gets the expediente without the clinical part, and the PDF says so) | build |
| A2 | **Consulta** (one consultation alone) | Consultation detail (`/consultas/[id]`): «Imprimir consulta» | `consultations:read` (+ the patient block only with `patients:read`, as the screen) | build |
| B | **Bitácora** (the filtered view) | Bitácora (`/administracion/bitacora`), next to the filters: «Descargar PDF» | `audit:read` | build |
| C | **Atenciones del día** (daily queue / attendance summary) | Cola (`/cola`): «Resumen del día (PDF)» | `queue:manage` (same as the queue screen) | build (the "one more": cheap, the queue snapshot already has everything) |
| P1 | Hoja para el propietario (receta / indicaciones: diagnosis, plan, next control, vaccines applied) | Consultation detail | `consultations:read` | **proposal**: needs Gustavo's call on what an owner may see (SOAP is clinical content) |
| P2 | Carné de vacunación / antiparasitarios (per patient, all applications + next dose dates) | Expediente | `consultations:read` | **proposal**: vaccines are free text today; a reliable card needs structured rows (schema change) |
| P3 | Listado de pacientes (Expedientes search result: N.º, name, species, owner) | Expedientes | `patients:read` | **proposal** |
| P4 | Resumen por rango de fechas (consultations per vet / per motivo, attendances per day) | Administración | new `reports:read`? | **proposal**: needs a permission decision |
| P5 | Constancia de atención (proof that the pet was attended on a date, signed) | Expediente | `patients:read` | **proposal** |

### A. Expediente del paciente
1. Header: clinic name, report title, patient name, N.º de expediente; generated at (es-SV, America/El_Salvador) and by
   (user name).
2. **Paciente:** name, N.º de expediente, especie (or «otra»), raza, sexo, edad (as the screen formats it), fecha de
   nacimiento (estimada), estado (activo / eliminado).
3. **Propietario:** name, teléfono **in full** (`7123-5512`: Gustavo's call, the clinic keeps the document; the screens
   stay masked). No DUI, email or address (the screen doesn't show them).
4. **Datos adicionales del paciente** (configurable fields, incl. «Alergias», «Comportamiento y manejo», «Requiere
   bozal»): read with the form version they were captured with (`loadRecordFields`), answered fields only, retired fields
   in their own block with their last known label — same as `DynamicFieldsView`.
5. **Historial clínico** (with `consultations:read` only): **closed consultations only** (Gustavo's call; drafts are
   left out until they are closed), newest first, counted as «N consultas cerradas», each one as the detail screen shows
   it: status, fecha de atención / cierre, veterinario responsable, motivos de la visita; signos vitales
   (peso, temperatura, Fr. C., Fr. R., T.LL.C., mucosas, deshidratación, with units); aplicaciones y seguimiento;
   motivo y notas SOAP; examen físico por sistemas (Anormal with its findings, marked with text not color); «Otros datos
   de la consulta» (configurable answers with the labels of the consultation's own form version); legacy `extraData`.
   Screen-only copy (the «Consulta cerrada: solo lectura.» banner) is not printed: the header and «Estado» say it.
   Capped at 300 consultations (technical cap; the PDF says so if reached).
   Without `consultations:read`: a line «El historial clínico no se incluye: tu usuario no tiene permiso para ver
   consultas.»
6. Long histories: each consultation starts with a header that is never left alone at the bottom of a page
   (`minPresenceAhead`); key/value rows and table rows don't split (`wrap={false}`); long SOAP text flows across pages.
   Each SOAP block (heading, label and text) is one Text with styled runs, so a page break can't draw a label over its
   text, and `orphans` keeps the label with the first line. react-pdf 4 can't paginate a breakable View whose first child
   is another breakable View (it squeezes or drops text), so composite blocks return fragments and a breakable View
   starts with an unbreakable child or a Text. A unit test shifts the content line by line across the page break and
   checks that no text is drawn over text or below the footer.

### A2. Consulta
The patient block (name, N.º, species, owner with the full phone) + the same consultation block as in A, plus a
signature line «Médico veterinario responsable». File name `consulta-<N.º expediente>-<fecha>.pdf`.
**Closed consultations only:** a draft has no «Imprimir consulta» button, and the route answers 409
`CONSULTATION_NOT_CLOSED` («Solo se pueden imprimir consultas cerradas. Cierra la consulta primero.») if called anyway.

### B. Bitácora
The filters and sort of the screen (usuario, tipo de registro, ID del registro, desde, hasta; orden) are printed at the
top. Rows: fecha y hora (es-SV, El Salvador), usuario («Sistema / sin sesión»), acción, registro (type · label · short id,
labels resolved with the viewer's permissions exactly as the screen does), and the from → to table of each row
(«Campo / Antes / Después»), formatted by the **same function as the screen** (moved out of `ChangesDetail.tsx` into
`src/lib/audit/changes-format.ts`), so redactions are identical: SOAP, vitals and motivos are already stored without
values; configurable fields with their captured labels. IP as on the screen.
All pages of the filter, not only the 25 on screen: up to 1 000 rows (technical cap); past it the PDF says «Se
incluyen los primeros 1 000 registros; acota las fechas para ver el resto.»
The filters go in a **POST body**, never in the export URL (the «ID del registro» filter may hold an email).

### C. Atenciones del día
From `queueService.snapshot()`: date, counts (atendidos, en consulta, en espera, no se presentaron, cancelados) as summary
boxes (planilla-sv's totals), then one table per status: turno, llegada, paciente (N.º), especie, propietario (full
phone with `patients:read`, the snapshot's masked one otherwise), motivos, emergencia (text), atendió. Today only (the snapshot's day).

## 2. Rendering: server-side
planilla-sv renders in the browser with `PDFDownloadLink`. Here we render **on the server** in route handlers
(`renderToBuffer`, Node runtime; `@react-pdf/renderer` is in Next's default `serverExternalPackages`, so it works on
Vercel serverless without config):
- Permission checks and data assembly stay on the server; the browser never receives the full clinical history as JSON.
- No ~1 MB PDF library in the client bundle.
- Tests can fetch the endpoint and check the bytes.

Routes (all `no-store`, `Content-Disposition: attachment`, ids only in paths, never names):
`GET /api/reports/patients/[id]`, `GET /api/reports/consultations/[id]`, `POST /api/reports/audit-log` (filters in the
body, same-origin check), `GET /api/reports/queue/today`. Each uses `route({ permission })` (`withPermission`), and the
services re-check their own permissions as the screens do.

Client: one `PdfDownloadButton` (useMutation: fetch → blob → download; «Generando PDF…» while pending, an inline error
with «Reintentar» on failure). No effects.

## 3. Shared building blocks (`src/modules/reports/pdf/`)
- Letter size, Helvetica (built-in; Latin-1 covers Spanish), planilla-sv's look: header with clinic name left and report
  title/meta right, divider, uppercase section labels, zebra-free tables with a grey header row repeated on each page,
  summary boxes, signature lines.
- Fixed footer on every page: «Generado el <fecha y hora> por <usuario>» left, «Página X de Y» right; clinic name.
- PDF colors live in one constant (`pdf/theme.ts`): a PDF can't read the CSS tokens, so the palette mirrors them (teal
  accents, crimson only for the brand mark, red only for clinical alerts such as allergies / «Anormal»), always with text.
- `pdfText()` maps characters Helvetica can't draw (arrows, emoji…) to safe text, so user input never breaks a page.

## 4. Audit of exports
`docs/audit.md`: "Viewing records is not logged", and `AuditAction` is a Prisma enum (adding `EXPORT` needs a migration,
which this branch may not do). So exports are **not** logged. **Proposal:** add `EXPORT` to `AuditAction` and log
`auditEvent(EXPORT)` with the report type and record id (no content) for A, A2 and B in a follow-up.

## 5. Help guide
New steps: A in «Expediente y consulta clínica», A2 there too, B in the administración section, C in the queue section,
each gated by the same permission as its button.

## 6. Verification
tsc, lint, build, `npm test`, `test:ui`, isolated DB suites; unit tests render each document and check its text
(inflate the PDF streams with `node:zlib`, no new deps); e2e on a fresh `veterinaria_e2e_pdf_*` DB, production build,
port 3500: each button downloads a file starting with `%PDF` with its key text, recepción gets no clinical history.

## Decided (Gustavo, 2026-12-03)
- Owner phone: **in full** in every PDF; the screens stay masked.
- Expediente PDF: **closed consultations only**. «Imprimir consulta» on a draft: the button is hidden **and** the route
  refuses it (409), so a direct link can't print a draft either.

## Open questions
1. Export logging (§4): add `EXPORT` to the bitácora (needs a migration)?
2. Which proposal comes next, and for P1 which fields an owner may receive.
