import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HistoryLoadResult } from "../../loaders/history.loader";
import type { ConsultationSummary } from "../../types";
import { ConsultationHistoryView, historyHref } from "./ConsultationHistoryView";

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const patient = { id: PATIENT, name: "Luna", species: "CAT" as const, breed: "Siamés", active: true };

function entry(overrides: Partial<ConsultationSummary> = {}): ConsultationSummary {
  return {
    id: "c3000000-0000-4000-8000-000000000003",
    status: "DRAFT",
    version: 2,
    attendedAt: new Date("2026-11-15T15:00:00.000Z"),
    closedAt: null,
    veterinarian: { id: "vet-a", name: "Dra. A" },
    chiefComplaintPreview: "Vómito desde ayer",
    diagnosisPreview: null,
    ...overrides,
  };
}

const closedEntry = entry({
  id: "c2000000-0000-4000-8000-000000000002",
  status: "CLOSED",
  attendedAt: new Date("2026-10-01T15:00:00.000Z"),
  closedAt: new Date("2026-10-01T16:00:00.000Z"),
  veterinarian: { id: "vet-b", name: "Dr. B" },
  chiefComplaintPreview: "Control",
  diagnosisPreview: "Sano",
});

function ok(overrides: Partial<Extract<HistoryLoadResult, { kind: "ok" }>> = {}): HistoryLoadResult {
  return { kind: "ok", patientId: PATIENT, patient, page: { entries: [entry(), closedEntry], nextCursor: null }, filter: "todas", cursor: undefined, canCreate: true, ...overrides };
}

const renderView = (result: HistoryLoadResult) => render(<ConsultationHistoryView result={result} patientId={PATIENT} />);

describe("history with results", () => {
  it("shows the patient header with name, species, breed and state", () => {
    renderView(ok());
    expect(screen.getByRole("heading", { level: 1, name: "Historial clínico" })).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Paciente" });
    expect(card).toHaveTextContent("Luna");
    expect(card).toHaveTextContent("Gato · Siamés");
    expect(card).toHaveTextContent("Activo");
  });

  it("lists entries in the service order with date, status, responsible vet and previews", () => {
    renderView(ok());
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Borrador");
    expect(items[0]).toHaveTextContent("Dra. A");
    expect(items[0]).toHaveTextContent("Vómito desde ayer");
    expect(items[0]).toHaveTextContent("Sin registrar"); // no diagnosis yet
    expect(items[1]).toHaveTextContent("Cerrada");
    expect(items[1]).toHaveTextContent("Dr. B");
    expect(items[1]).toHaveTextContent("Sano");
    expect(within(items[0]).getByText("Borrador").querySelector("svg")).toHaveAttribute("aria-hidden", "true"); // icon + text, not color alone
  });

  it("links each entry to its detail with a descriptive name", () => {
    renderView(ok());
    const link = screen.getByRole("link", { name: /^Consulta del 15 nov 2026/ });
    expect(link).toHaveAttribute("href", "/consultas/c3000000-0000-4000-8000-000000000003");
    expect(screen.getByRole("link", { name: /^Consulta del 1 oct 2026/ })).toHaveAttribute("href", "/consultas/c2000000-0000-4000-8000-000000000002");
  });

  it("never prints fields absent from the history DTO (e.g. full SOAP) nor internal ids as text", () => {
    renderView(ok());
    expect(document.body).not.toHaveTextContent(PATIENT);
    expect(document.body).not.toHaveTextContent("vet-a");
    expect(document.body).not.toHaveTextContent("c3000000");
  });

  it("links back to the expediente only for an active patient whose header was loaded", () => {
    const { unmount } = renderView(ok());
    expect(screen.getByRole("link", { name: "Expediente de Luna" })).toHaveAttribute("href", `/pacientes/${PATIENT}`);
    unmount();
    renderView(ok({ patient: { ...patient, active: false }, canCreate: false }));
    expect(screen.queryByRole("link", { name: /^Expediente/ })).not.toBeInTheDocument();
  });

  it("keeps each entry's link name short; the card's «Ver» is decorative", () => {
    renderView(ok());
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(within(items[0]).getAllByRole("link")).toHaveLength(1);
    expect(within(items[0]).getByText("Ver").closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
  });

  it("offers a new consultation only when allowed", () => {
    const { unmount } = renderView(ok());
    expect(screen.getByRole("link", { name: "Nueva consulta" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}/nueva`);
    unmount();
    renderView(ok({ canCreate: false }));
    expect(screen.queryByRole("link", { name: "Nueva consulta" })).not.toBeInTheDocument();
  });
});

describe("filters and pagination", () => {
  it("renders the three filters as links, marking the current one", () => {
    renderView(ok({ filter: "borradores" }));
    const nav = screen.getByRole("navigation", { name: "Filtrar por estado" });
    expect(within(nav).getByRole("link", { name: "Todas" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    const drafts = within(nav).getByRole("link", { name: "Borradores" });
    expect(drafts).toHaveAttribute("href", `/consultas/paciente/${PATIENT}?estado=borradores`);
    expect(drafts).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Cerradas" })).not.toHaveAttribute("aria-current");
  });

  it("links to the next page with the backend cursor, keeping the filter", () => {
    renderView(ok({ filter: "cerradas", page: { entries: [closedEntry], nextCursor: "CURSOR_2" } }));
    const nav = screen.getByRole("navigation", { name: "Paginación" });
    expect(within(nav).getByRole("link", { name: "Más antiguas" })).toHaveAttribute(
      "href",
      `/consultas/paciente/${PATIENT}?estado=cerradas&cursor=CURSOR_2`,
    );
    expect(within(nav).queryByRole("link", { name: "Más recientes" })).not.toBeInTheDocument();
  });

  it("on a later page links back to the first one", () => {
    renderView(ok({ cursor: "CURSOR_2", page: { entries: [closedEntry], nextCursor: null } }));
    const nav = screen.getByRole("navigation", { name: "Paginación" });
    expect(within(nav).getByRole("link", { name: "Más recientes" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    expect(within(nav).queryByRole("link", { name: "Más antiguas" })).not.toBeInTheDocument();
  });

  it("has no pagination on a single page", () => {
    renderView(ok());
    expect(screen.queryByRole("navigation", { name: "Paginación" })).not.toBeInTheDocument();
  });

  it("builds URLs without default values and encodes the cursor", () => {
    expect(historyHref(PATIENT, "todas")).toBe(`/consultas/paciente/${PATIENT}`);
    expect(historyHref(PATIENT, "todas", "a+b/c")).toBe(`/consultas/paciente/${PATIENT}?cursor=a%2Bb%2Fc`);
  });
});

describe("empty and inactive", () => {
  it("shows an empty state for a patient without consultations", () => {
    renderView(ok({ page: { entries: [], nextCursor: null } }));
    expect(screen.getByRole("region", { name: "Sin consultas" })).toHaveTextContent("Este paciente aún no tiene consultas registradas.");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("explains an empty filter", () => {
    renderView(ok({ filter: "borradores", page: { entries: [], nextCursor: null } }));
    expect(screen.getByText("Este paciente no tiene borradores pendientes.")).toBeInTheDocument();
  });

  it("without the patient header (no patients:read): the history and its links still work", () => {
    renderView(ok({ patient: null, canCreate: false, page: { entries: [closedEntry], nextCursor: "CURSOR_2" } }));
    expect(screen.queryByText("Luna")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Expediente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nueva consulta" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Más antiguas" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}?cursor=CURSOR_2`);
  });

  it("shows a deactivated patient's history with a notice and no new consultation", () => {
    renderView(ok({ patient: { ...patient, active: false }, canCreate: false }));
    expect(screen.getByRole("region", { name: "Paciente" })).toHaveTextContent("Desactivado");
    expect(screen.getByText(/Paciente desactivado: puedes consultar su historial, pero no registrar consultas nuevas\./)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Nueva consulta" })).not.toBeInTheDocument();
  });
});

describe("error states", () => {
  it.each([
    [{ kind: "forbidden" }, "Acceso denegado"],
    [{ kind: "patient-not-found" }, "Paciente no encontrado"],
    [{ kind: "unexpected" }, "No se pudo cargar el historial"],
  ] as const)("%j shows %s as an alert, without patient data", (result, title) => {
    renderView(result);
    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByRole("region", { name: "Paciente" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("offers the first page after an invalid cursor", () => {
    renderView({ kind: "invalid-cursor", patientId: PATIENT, filter: "cerradas" });
    expect(screen.getByRole("alert")).toHaveTextContent("Enlace de paginación no válido");
    expect(screen.getByRole("link", { name: "Ir a la primera página" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}?estado=cerradas`);
  });

  it("never shows technical details", () => {
    renderView({ kind: "unexpected" });
    expect(document.body).not.toHaveTextContent(/prisma|sql|stack|P\d{4}/i);
  });
});
