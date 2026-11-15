/**
 * The two route pages: permission checked on the server first, then the
 * loader with the session user, then the view. Auth and loaders are mocked.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const auth = vi.hoisted(() => ({ requirePagePermission: vi.fn() }));
vi.mock("@/lib/auth/authorize", () => ({ requirePagePermission: auth.requirePagePermission }));

const loaders = vi.hoisted(() => ({ loadPatientHistory: vi.fn(), loadConsultationDetail: vi.fn() }));
vi.mock("@/modules/consultations/loaders/history.loader", () => ({ loadPatientHistory: loaders.loadPatientHistory }));
vi.mock("@/modules/consultations/loaders/detail.loader", () => ({ loadConsultationDetail: loaders.loadConsultationDetail }));

const { default: PatientHistoryPage } = await import("@/app/(app)/consultas/paciente/[patientId]/page");
const { default: ConsultationDetailPage } = await import("@/app/(app)/consultas/[consultationId]/page");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";
const user = { id: "u1", permissions: ["consultations:read"] };

class RedirectSignal extends Error {}

beforeEach(() => {
  vi.clearAllMocks();
  auth.requirePagePermission.mockResolvedValue(user);
  loaders.loadPatientHistory.mockResolvedValue({ kind: "patient-not-found" });
  loaders.loadConsultationDetail.mockResolvedValue({ kind: "not-found" });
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
