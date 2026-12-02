import { screen } from "@testing-library/react";
// Every render gets a fresh QueryClient: the forms and record actions write through useMutation.
import { renderWithQueryClient as render } from "@/test/query-client";
import { describe, expect, it, vi } from "vitest";
import { consultationDetail, FIXTURE_PATIENT } from "../../ui/test-fixtures";

vi.mock("../../actions/consultation.actions", () => ({
  updateConsultationDraftAction: vi.fn(),
  getConsultationForEditAction: vi.fn(),
  closeConsultationAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { EditConsultationView } = await import("./EditConsultationView");

const patient = { id: FIXTURE_PATIENT, name: "Luna", species: "CAT" as const, breed: null, active: true };

describe("EditConsultationView", () => {
  it("DRAFT: heading, patient, consultation facts and the preloaded form", () => {
    render(<EditConsultationView result={{ kind: "ok", consultation: consultationDetail(), patient }} />);
    expect(screen.getByRole("heading", { level: 1, name: "Editar borrador" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Paciente" })).toHaveTextContent("Luna");
    const facts = screen.getByLabelText("Datos de la consulta");
    expect(facts).toHaveTextContent("Borrador");
    expect(facts).toHaveTextContent("Dra. A"); // original responsible veterinarian
    expect(screen.getByRole("textbox", { name: "Motivo de consulta" })).toHaveValue("Cojera");
    expect(screen.getAllByRole("link", { name: "Ver consulta" })).toHaveLength(1);
  });

  it("inactive patient: the draft stays editable, with a notice", () => {
    render(<EditConsultationView result={{ kind: "ok", consultation: consultationDetail(), patient: { ...patient, active: false } }} />);
    expect(screen.getByText(/Paciente desactivado: puedes completar este borrador/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Motivo de consulta" })).toBeEnabled();
  });

  it("works without the patient header", () => {
    render(<EditConsultationView result={{ kind: "ok", consultation: consultationDetail(), patient: null }} />);
    expect(screen.queryByRole("region", { name: "Paciente" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Motivo de consulta" })).toBeInTheDocument();
  });

  it.each([
    ["forbidden", "Acceso denegado"],
    ["not-found", "Consulta no encontrada"],
    ["unexpected", "No se pudo cargar la consulta"],
  ] as const)("%s: alert and no form", (kind, title) => {
    render(<EditConsultationView result={{ kind }} />);
    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
