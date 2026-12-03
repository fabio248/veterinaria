import { screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderWithQueryClient } from "@/test/query-client";
import { describe, expect, it } from "vitest";
import type { DetailLoadResult } from "../../loaders/detail.loader";
import { consultationDetail, FIXTURE_CONSULTATION, FIXTURE_PATIENT } from "../../ui/test-fixtures";
import { ConsultationDetailView } from "./ConsultationDetailView";

/** «Imprimir consulta» downloads through React Query. */
const render = (ui: ReactElement) => renderWithQueryClient(ui);

const patient = { id: FIXTURE_PATIENT, name: "Luna", species: "CAT" as const, breed: null, active: true };

const closed = consultationDetail({
  status: "CLOSED",
  closedAt: new Date("2026-11-15T16:30:00.000Z"),
  chiefComplaint: "Vómito",
  subjective: "Desde ayer.\nNo come.",
  objective: "Abdomen sensible",
  diagnosis: "Gastritis (provisional)",
  plan: "Dieta blanda",
  weightKg: 4.25,
  temperatureC: 39.4,
  heartRateBpm: 140,
  respiratoryRateRpm: null,
  capillaryRefillSec: 1.5,
  physicalExam: {
    ojos: { status: "normal" },
    digestivo_abdomen: { status: "abnormal", notes: "Dolor a la palpación" },
    nervioso: { status: "not_evaluated", notes: "Paciente agresivo" },
    sistema_antiguo: { status: "abnormal", notes: "Registrado con otro catálogo" },
  },
  veterinarian: { id: "vet-a", name: "Dra. A" },
});

const ok = (overrides = {}, withPatient: typeof patient | null = patient, canEdit = false): DetailLoadResult => ({
  kind: "ok",
  consultation: { ...closed, ...overrides },
  patient: withPatient,
  canEdit,
});

describe("edit link", () => {
  it("offers editing a draft when allowed", () => {
    render(<ConsultationDetailView result={ok({ status: "DRAFT", closedAt: null }, patient, true)} />);
    expect(screen.getByRole("link", { name: "Editar borrador" })).toHaveAttribute("href", `/consultas/${FIXTURE_CONSULTATION}/editar`);
  });

  it("offers nothing without permission (canEdit false)", () => {
    render(<ConsultationDetailView result={ok({ status: "DRAFT", closedAt: null }, patient, false)} />);
    expect(screen.queryByRole("link", { name: "Editar borrador" })).not.toBeInTheDocument();
  });
});

const renderView = (result: DetailLoadResult) => render(<ConsultationDetailView result={result} />);

describe("closed consultation", () => {
  it("shows status, dates and the original responsible veterinarian", () => {
    renderView(ok());
    expect(screen.getByRole("heading", { level: 1, name: /^Consulta del 15 nov 2026/ })).toBeInTheDocument();
    const meta = screen.getByLabelText("Datos de la consulta");
    expect(meta).toHaveTextContent("Cerrada");
    expect(meta).toHaveTextContent("Fecha de atención");
    expect(meta).toHaveTextContent("Fecha de cierre");
    expect(meta).toHaveTextContent("Veterinario responsable");
    expect(meta).toHaveTextContent("Dra. A");
  });

  it("is read-only: notice, no form controls, no edit or reopen actions", () => {
    renderView(ok());
    expect(screen.getByText("Consulta cerrada: solo lectura. No se puede modificar ni reabrir.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    // The only button is «Imprimir consulta» (a download): nothing that edits or reopens.
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Imprimir consulta"]);
    expect(screen.queryByRole("link", { name: /editar|reabrir|cerrar/i })).not.toBeInTheDocument();
  });

  it("renders the SOAP sections, keeping line breaks", () => {
    renderView(ok());
    const soap = screen.getByRole("region", { name: "Motivo y notas SOAP" });
    for (const text of ["Motivo de consulta", "Vómito", "S — Anamnesis", "Abdomen sensible", "Gastritis (provisional)", "Dieta blanda"]) {
      expect(soap).toHaveTextContent(text);
    }
    expect(within(soap).getByText(/Desde ayer\.\s+No come\./)).toBeInTheDocument();
  });

  it("renders vital signs with units, and Sin registrar when missing", () => {
    renderView(ok());
    const vitals = screen.getByRole("region", { name: "Signos vitales" });
    expect(vitals).toHaveTextContent("4.25 kg");
    expect(vitals).toHaveTextContent("39.4 °C");
    expect(vitals).toHaveTextContent("140 lpm");
    expect(vitals).toHaveTextContent("1.5 s");
    expect(within(vitals).getByText("kg")).toHaveAttribute("title", "kilogramos");
    const respiratory = within(vitals).getByText("Fr. R. (frecuencia respiratoria)").parentElement!;
    expect(respiratory).toHaveTextContent("Sin registrar");
  });

  it("renders recorded systems with status and notes, additional systems, and the unrecorded ones", () => {
    renderView(ok());
    const exam = screen.getByRole("region", { name: "Examen físico por sistemas" });
    const items = within(exam).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "OjosNormal",
      "Digestivo / AbdomenAnormalDolor a la palpación",
      "NerviosoNo evaluadoPaciente agresivo",
      "Sistema antiguo (sistema adicional)AnormalRegistrado con otro catálogo",
    ]);
    expect(exam).toHaveTextContent("Sin registrar: Piel y anexos, Oídos");
  });

  it("flags abnormal systems with a warning icon and the status text, not color alone", () => {
    renderView(ok());
    const exam = screen.getByRole("region", { name: "Examen físico por sistemas" });
    const [normal, abnormal, notEvaluated] = within(exam).getAllByRole("listitem");
    expect(abnormal).toHaveTextContent("Anormal");
    expect(abnormal.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(normal.querySelector("svg")).toBeNull();
    expect(notEvaluated.querySelector("svg")).toBeNull();
    expect(exam).toHaveTextContent("3 de 11 sistemas registrados");
  });

  it("never flags a vital sign: there are no reference ranges by species", () => {
    renderView(ok());
    const vitals = screen.getByRole("region", { name: "Signos vitales" });
    expect(vitals.querySelector("svg")).toBeNull();
    expect(vitals).not.toHaveTextContent(/rango|alerta/i);
  });

  it("links back to the patient's history without printing internal ids", () => {
    renderView(ok());
    expect(screen.getByRole("link", { name: "Historial clínico de Luna" })).toHaveAttribute("href", `/consultas/paciente/${FIXTURE_PATIENT}`);
    for (const id of [FIXTURE_PATIENT, FIXTURE_CONSULTATION, "vet-a"]) expect(document.body).not.toHaveTextContent(id);
  });
});

describe("draft and partial data", () => {
  it("shows a draft as not closed, without closing date", () => {
    renderView(ok({ status: "DRAFT", closedAt: null }));
    const meta = screen.getByLabelText("Datos de la consulta");
    expect(meta).toHaveTextContent("Borrador");
    expect(meta).not.toHaveTextContent("Fecha de cierre");
    expect(screen.getByText(/Borrador: la consulta aún no está cerrada/)).toBeInTheDocument();
    // Only closed consultations are printed.
    expect(screen.queryByRole("button", { name: "Imprimir consulta" })).not.toBeInTheDocument();
  });

  it("handles an empty draft: Sin registrar everywhere, no exam", () => {
    renderView(
      ok({
        status: "DRAFT",
        closedAt: null,
        chiefComplaint: null,
        subjective: null,
        objective: null,
        diagnosis: null,
        plan: null,
        weightKg: null,
        temperatureC: null,
        heartRateBpm: null,
        capillaryRefillSec: null,
        physicalExam: null,
      }),
    );
    expect(within(screen.getByRole("region", { name: "Motivo y notas SOAP" })).getAllByText("Sin registrar")).toHaveLength(5);
    // Five measurements plus mucosas and dehydration.
    expect(within(screen.getByRole("region", { name: "Signos vitales" })).getAllByText("Sin registrar")).toHaveLength(7);
    expect(screen.getByText("No se registró examen físico por sistemas.")).toBeInTheDocument();
  });

  it("still renders without the patient header", () => {
    renderView(ok({}, null));
    expect(screen.queryByRole("region", { name: "Paciente" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Historial clínico del paciente" })).toBeInTheDocument();
  });
});

describe("error states", () => {
  it.each([
    [{ kind: "forbidden" }, "Acceso denegado"],
    [{ kind: "not-found" }, "Consulta no encontrada"],
    [{ kind: "unexpected" }, "No se pudo cargar la consulta"],
  ] as const)("%j shows %s as an alert and no clinical content", (result, title) => {
    renderView(result);
    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByRole("region", { name: "Motivo y notas SOAP" })).not.toBeInTheDocument();
  });
});

describe("mucosas, dehydration and motivos", () => {
  it("shows mucosas and dehydration with the vital signs, and the motivos with the consultation data", () => {
    render(<ConsultationDetailView result={ok({ mucousMembranes: "ICTERIC", dehydration: "FROM_9_TO_11", reasons: ["VACCINATION", "DEWORMING"] })} />);
    const vitals = screen.getByRole("region", { name: "Signos vitales" });
    expect(within(vitals).getByText("Ictéricas")).toBeInTheDocument();
    expect(within(vitals).getByText("9 – 11 %")).toBeInTheDocument();
    expect(screen.getByText("Vacunas, Antiparasitario")).toBeInTheDocument();
  });
});
