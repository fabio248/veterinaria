import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { pdfPageCount, pdfText } from "@/test/pdf-text";
import { auditLogReport, dailyQueueReport, FIXTURE_META, FIXTURE_PATIENT, fullConsultation, patientRecordReport } from "../test-fixtures";
import { toPatientView } from "../view/patient-view";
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
      "••••-4567",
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
    expect(text).not.toContain("71234567");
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
});
