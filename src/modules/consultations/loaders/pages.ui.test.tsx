/**
 * The two route pages: permission checked on the server first, then the
 * loader with the session user, then the view. Auth and loaders are mocked.
 */
import { screen } from "@testing-library/react";
// The forms write through useMutation: every render gets a fresh QueryClient.
import { renderWithQueryClient as render } from "@/test/query-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const auth = vi.hoisted(() => ({ requirePagePermission: vi.fn() }));
vi.mock("@/lib/auth/authorize", () => ({ requirePagePermission: auth.requirePagePermission }));

const loaders = vi.hoisted(() => ({ loadPatientHistory: vi.fn(), loadConsultationDetail: vi.fn(), loadNewConsultation: vi.fn(), loadConsultationEdit: vi.fn() }));
vi.mock("@/modules/consultations/loaders/history.loader", () => ({ loadPatientHistory: loaders.loadPatientHistory }));
vi.mock("@/modules/consultations/loaders/detail.loader", () => ({ loadConsultationDetail: loaders.loadConsultationDetail }));
vi.mock("@/modules/consultations/loaders/new-consultation.loader", () => ({ loadNewConsultation: loaders.loadNewConsultation }));
vi.mock("@/modules/consultations/loaders/edit.loader", () => ({ loadConsultationEdit: loaders.loadConsultationEdit }));
const nav = vi.hoisted(() => ({ redirect: vi.fn((href: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { href }); }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), redirect: nav.redirect }));
vi.mock("@/modules/consultations/actions/consultation.actions", () => ({
  createConsultationDraftAction: vi.fn(),
  updateConsultationDraftAction: vi.fn(),
  getConsultationForEditAction: vi.fn(),
  closeConsultationAction: vi.fn(),
}));

const { default: PatientHistoryPage } = await import("@/app/(app)/consultas/paciente/[patientId]/page");
const { default: ConsultationDetailPage } = await import("@/app/(app)/consultas/[consultationId]/page");
const { default: NewConsultationPage } = await import("@/app/(app)/consultas/paciente/[patientId]/nueva/page");
const { default: EditConsultationPage } = await import("@/app/(app)/consultas/[consultationId]/editar/page");
const { consultationDetail } = await import("@/modules/consultations/ui/test-fixtures");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";
const user = { id: "u1", permissions: ["consultations:read"] };

class RedirectSignal extends Error {}

beforeEach(() => {
  vi.clearAllMocks();
  auth.requirePagePermission.mockResolvedValue(user);
  loaders.loadPatientHistory.mockResolvedValue({ kind: "patient-not-found" });
  loaders.loadConsultationDetail.mockResolvedValue({ kind: "not-found" });
  loaders.loadNewConsultation.mockResolvedValue({ kind: "patient-not-found" });
  loaders.loadConsultationEdit.mockResolvedValue({ kind: "not-found" });
});

describe("edit page", () => {
  const params = () => ({ params: Promise.resolve({ consultationId: CONSULTATION }) });

  it("checks consultations:write and consultations:read on the server before loading the consultation", async () => {
    render(await EditConsultationPage(params()));
    expect(auth.requirePagePermission.mock.calls).toEqual([["consultations:write"], ["consultations:read"]]);
    expect(loaders.loadConsultationEdit).toHaveBeenCalledWith(user, CONSULTATION);
    expect(auth.requirePagePermission.mock.invocationCallOrder[1]).toBeLessThan(loaders.loadConsultationEdit.mock.invocationCallOrder[0]);
    expect(screen.getByRole("alert")).toHaveTextContent("Consulta no encontrada");
  });

  it("loads nothing when the permission check redirects", async () => {
    auth.requirePagePermission.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(EditConsultationPage(params())).rejects.toBeInstanceOf(RedirectSignal);
    expect(loaders.loadConsultationEdit).not.toHaveBeenCalled();
  });

  it("sends a CLOSED consultation to its read-only detail (no form)", async () => {
    loaders.loadConsultationEdit.mockResolvedValue({ kind: "closed", consultationId: CONSULTATION });
    await expect(EditConsultationPage(params())).rejects.toMatchObject({ href: `/consultas/${CONSULTATION}` });
    expect(nav.redirect).toHaveBeenCalledWith(`/consultas/${CONSULTATION}`);
  });

  it("renders the preloaded form for a DRAFT", async () => {
    loaders.loadConsultationEdit.mockResolvedValue({ kind: "ok", consultation: consultationDetail(), patient: null });
    render(await EditConsultationPage(params()));
    expect(screen.getByRole("textbox", { name: "Motivo de consulta" })).toHaveValue("Cojera");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });
});

describe("new consultation page", () => {
  it("checks consultations:write and consultations:read on the server before loading the patient", async () => {
    render(await NewConsultationPage({ params: Promise.resolve({ patientId: PATIENT }) }));
    expect(auth.requirePagePermission.mock.calls).toEqual([["consultations:write"], ["consultations:read"]]);
    expect(loaders.loadNewConsultation).toHaveBeenCalledWith(user, PATIENT);
    expect(auth.requirePagePermission.mock.invocationCallOrder[1]).toBeLessThan(loaders.loadNewConsultation.mock.invocationCallOrder[0]);
    expect(screen.getByRole("alert")).toHaveTextContent("Paciente no encontrado");
  });

  it("loads nothing when the permission check redirects", async () => {
    auth.requirePagePermission.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(NewConsultationPage({ params: Promise.resolve({ patientId: PATIENT }) })).rejects.toBeInstanceOf(RedirectSignal);
    expect(loaders.loadNewConsultation).not.toHaveBeenCalled();
  });

  it("loads nothing for a user with write but without read (sin acceso)", async () => {
    auth.requirePagePermission.mockImplementation(async (permission: string) => {
      if (permission === "consultations:read") throw new RedirectSignal("NEXT_REDIRECT");
      return user;
    });
    await expect(NewConsultationPage({ params: Promise.resolve({ patientId: PATIENT }) })).rejects.toBeInstanceOf(RedirectSignal);
    expect(loaders.loadNewConsultation).not.toHaveBeenCalled();
  });

  it("gives the form the patient id from the server header", async () => {
    loaders.loadNewConsultation.mockResolvedValue({ kind: "ok", patient: { id: PATIENT, name: "Luna", species: "CAT", breed: null, active: true } });
    render(await NewConsultationPage({ params: Promise.resolve({ patientId: PATIENT }) }));
    expect(screen.getByRole("button", { name: "Guardar borrador" })).toBeInTheDocument();
  });
});

describe("history page", () => {
  it("checks consultations:read on the server, then loads with the session user and URL", async () => {
    render(await PatientHistoryPage({ params: Promise.resolve({ patientId: PATIENT }), searchParams: Promise.resolve({ estado: "cerradas" }) }));
    expect(auth.requirePagePermission).toHaveBeenCalledWith("consultations:read");
    expect(loaders.loadPatientHistory).toHaveBeenCalledWith(user, PATIENT, { estado: "cerradas" });
    expect(auth.requirePagePermission.mock.invocationCallOrder[0]).toBeLessThan(loaders.loadPatientHistory.mock.invocationCallOrder[0]);
    expect(screen.getByRole("alert")).toHaveTextContent("Paciente no encontrado");
  });

  it("loads nothing when the permission check redirects (no session / sin acceso)", async () => {
    auth.requirePagePermission.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(PatientHistoryPage({ params: Promise.resolve({ patientId: PATIENT }), searchParams: Promise.resolve({}) })).rejects.toBeInstanceOf(
      RedirectSignal,
    );
    expect(loaders.loadPatientHistory).not.toHaveBeenCalled();
  });
});

describe("detail page", () => {
  it("checks consultations:read on the server, then loads with the session user", async () => {
    render(await ConsultationDetailPage({ params: Promise.resolve({ consultationId: CONSULTATION }) }));
    expect(auth.requirePagePermission).toHaveBeenCalledWith("consultations:read");
    expect(loaders.loadConsultationDetail).toHaveBeenCalledWith(user, CONSULTATION);
    expect(screen.getByRole("alert")).toHaveTextContent("Consulta no encontrada");
  });

  it("loads nothing when the permission check redirects", async () => {
    auth.requirePagePermission.mockRejectedValue(new RedirectSignal("NEXT_REDIRECT"));
    await expect(ConsultationDetailPage({ params: Promise.resolve({ consultationId: CONSULTATION }) })).rejects.toBeInstanceOf(RedirectSignal);
    expect(loaders.loadConsultationDetail).not.toHaveBeenCalled();
  });
});
