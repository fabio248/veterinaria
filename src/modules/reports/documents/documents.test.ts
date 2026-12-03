import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { overlappingRuns, pdfPageCount, pdfText, pdfTextRuns } from "@/test/pdf-text";
import { auditLogReport, dailyQueueReport, FIXTURE_META, FIXTURE_PATIENT, fullConsultation, PATIENT_FORM, patientRecordReport } from "../test-fixtures";
import { PDF_PAGE } from "../pdf/theme";
import { toPatientView, toProfileView } from "../view/patient-view";
import { AuditLogPdf } from "./AuditLogPdf";
import { ConsultationPdf } from "./ConsultationPdf";
import { DailyQueuePdf } from "./DailyQueuePdf";
import { PatientRecordPdf } from "./PatientRecordPdf";

async function render(element: ReactElement): Promise<{ bytes: Buffer; text: string; pages: number }> {
  const bytes = await renderToBuffer(element as ReactElement<DocumentProps>);
  // Text operations may split a phrase where a line wraps, and labels are drawn in uppercase:
  // compare lowercased, with collapsed whitespace (see `has`).
  return { bytes, text: pdfText(bytes).replace(/\s+/g, " ").toLowerCase(), pages: pdfPageCount(bytes) };
}

describe("PDF reports", () => {
  it("expediente: patient, owner, datos adicionales and the clinical history", async () => {
    const { bytes, text, pages } = await render(createElement(PatientRecordPdf, { report: patientRecordReport(2) }));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    for (const expected of [
      "Clínica Veterinaria UES",
      "Expediente del paciente",
      "N.º de expediente 2026-0012",
      "Ana María Pérez",
      "7123-4567",
      "Datos adicionales del paciente",
      "Penicilina",
      "Campos retirados del formulario",
      "Historial clínico",
      "2 consultas",
      "Consulta del 30 nov 2026, 9:00 a. m.",
      "Borrador",
      "Pulso femoral",
      "96 lpm",
      "Anormal",
      "Generado el 3 de diciembre de 2026, 10:15 a. m. por Médico Dev",
      `Página 1 de ${pages}`,
    ]) {
      expect(text).toContain(expected.toLowerCase());
    }
    // Characters the font can't draw were replaced, never printed as garbage.
    expect(text).toContain("derecho -> desde ayer");
  });

  it("expediente without consultations:read says the history isn't included", async () => {
    const report = { ...patientRecordReport(0), history: { kind: "hidden" as const } };
    const { text } = await render(createElement(PatientRecordPdf, { report }));
    expect(text).toContain("el historial clínico no se incluye: tu usuario no tiene permiso para ver consultas.");
    expect(text).not.toContain("signos vitales");
  });

  it("a long history breaks into numbered pages with the running title", async () => {
    const { text, pages } = await render(createElement(PatientRecordPdf, { report: patientRecordReport(25) }));
    expect(pages).toBeGreaterThan(10);
    expect(text).toContain(`página ${pages} de ${pages}`);
    expect(text).toContain("clínica veterinaria ues · expediente del paciente · max");
    expect(text.match(/consulta del /g)?.length).toBeGreaterThanOrEqual(25);
  });

  it("consultation alone, with the vet's signature line", async () => {
    const { text } = await render(
      createElement(ConsultationPdf, { report: { meta: FIXTURE_META, patient: toPatientView(FIXTURE_PATIENT, "2026-12-03"), consultation: fullConsultation(1) } }),
    );
    for (const expected of ["Consulta clínica", "Max", "Cerrada", "S — Anamnesis", "Meloxicam", "Firma y sello del médico veterinario responsable"]) {
      expect(text).toContain(expected.toLowerCase());
    }
  });

  it("bitácora: filters, rows and before/after values as given", async () => {
    const { text } = await render(createElement(AuditLogPdf, { report: { ...auditLogReport(3), capped: true } }));
    for (const expected of ["Bitácora", "Consulta clínica", "Fecha, más recientes primero", "Pulso femoral (formulario)", "96 lpm", "Sistema / sin sesión", "Sin cambios de campos.", "IP: 127.0.0.1", "Se incluyen los primeros 3 registros"]) {
      expect(text).toContain(expected.toLowerCase());
    }
  });

  it("atenciones del día: totals and the emergency in words", async () => {
    const { text } = await render(createElement(DailyQueuePdf, { report: dailyQueueReport() }));
    for (const expected of ["Atenciones del día", "Turnos del día", "Atendidos", "Emergencia", "Sin turnos.", "Canino · N.º 2026-0012"]) {
      expect(text).toContain(expected.toLowerCase());
    }
  });

  // Regression: at a page break the SOAP labels were drawn on top of their notes and a block was
  // dropped. The allergy text pushes the consultation down line by line, so the SOAP block meets the
  // page break at every offset; a long note must flow across pages the same way.
  describe("page breaks never draw text over text nor drop a block", () => {
    const longNote = Array.from({ length: 40 }, (_, line) => `Línea ${line + 1} de la anamnesis.`).join("\n");
    const cases = [
      ...Array.from({ length: 36 }, (_, shift) => ({ shift, subjective: undefined as string | undefined })),
      ...[0, 7, 14, 21].map((shift) => ({ shift, subjective: longNote })),
    ];
    it.each(cases)("allergy lines $shift, long note: $subjective", async ({ shift, subjective }) => {
      const base = patientRecordReport(0);
      const report = {
        ...base,
        profile: toProfileView({
          definition: PATIENT_FORM,
          values: { alergias: Array.from({ length: shift + 1 }, (_, line) => `Alergia ${line + 1}`).join("\n") },
          retired: new Map(),
        }),
        history: { kind: "ok" as const, consultations: [fullConsultation(1, subjective ? { subjective } : {})], capped: false },
      };
      const bytes = await renderToBuffer(createElement(PatientRecordPdf, { report }) as ReactElement<DocumentProps>);
      const runs = pdfTextRuns(bytes);
      const overlaps = overlappingRuns(runs).map(([a, b]) => `p${a.page} «${a.text}» / «${b.text}»`);
      expect(overlaps).toEqual([]);
      // Nothing drawn below the content area (it would be cut off or land on the footer).
      const footerY = PDF_PAGE.height.portrait - PDF_PAGE.footerFromBottom;
      const contentBottom = PDF_PAGE.height.portrait - PDF_PAGE.padding.bottom;
      const isFooter = (run: { y: number; text: string }) => run.y >= footerY && run.y <= footerY + 10 && /^Página \d+ de \d+$|Generado el/.test(run.text);
      expect(runs.filter((run) => run.y > contentBottom + 2 && !isFooter(run)).map((run) => `p${run.page} «${run.text}» y=${run.y.toFixed(0)}`)).toEqual([]);
      const text = pdfText(bytes).replace(/\s+/g, " ").toLowerCase();
      for (const label of ["motivo de consulta", "s — anamnesis", "o — hallazgos objetivos", "a — diagnóstico", "p — plan"]) {
        expect(text.split(label).length - 1, label).toBe(1);
      }
      for (const value of ["dolor a la palpación de la rodilla derecha.", "esguince leve (presuntivo).", subjective ? "línea 40 de la anamnesis." : "sin vómitos ni diarrea."]) {
        expect(text).toContain(value);
      }
    });
  });
});
