import { screen } from "@testing-library/react";
// Every render gets a fresh QueryClient: the forms and record actions write through useMutation.
import { renderWithQueryClient as render } from "@/test/query-client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../../actions/consultation.actions", () => ({ createConsultationDraftAction: vi.fn() }));

const { NewConsultationView } = await import("./NewConsultationView");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const patient = { id: PATIENT, name: "Luna", species: "CAT" as const, breed: null, active: true };

describe("NewConsultationView", () => {
  it("active patient: header and a usable form", () => {
    render(<NewConsultationView result={{ kind: "ok", patient, reasons: [] }} patientId={PATIENT} />);
    expect(screen.getByRole("heading", { level: 1, name: "Nueva consulta" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Paciente" })).toHaveTextContent("Luna");
    expect(screen.getByRole("textbox", { name: "Motivo de consulta" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Guardar borrador" })).toBeEnabled();
    expect(screen.getByText(/Quedarás como veterinario responsable/)).toBeInTheDocument();
    // One back link, rendered by the form so it can guard unsaved changes; before the heading.
    const back = screen.getByRole("link", { name: "Historial clínico" });
    expect(screen.getAllByRole("link", { name: "Historial clínico" })).toHaveLength(1);
    expect(back.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("inactive patient: explains why and shows no form", () => {
    render(<NewConsultationView result={{ kind: "inactive", patient: { ...patient, active: false } }} patientId={PATIENT} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Paciente desactivado");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar borrador" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver historial clínico" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
  });

  it.each([
    ["forbidden", "Acceso denegado"],
    ["patient-not-found", "Paciente no encontrado"],
    ["unexpected", "No se pudo preparar la consulta"],
  ] as const)("%s: alert and no form", (kind, title) => {
    render(<NewConsultationView result={{ kind }} patientId={PATIENT} />);
    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
