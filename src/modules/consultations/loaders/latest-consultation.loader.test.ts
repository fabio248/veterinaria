/**
 * The expediente's «Última consulta» read: gated by consultations:read before
 * any query, through the history service with a page of one. Service mocked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const services = vi.hoisted(() => ({ listPatientConsultations: vi.fn() }));
vi.mock("../service/consultation.service", () => ({ listPatientConsultations: services.listPatientConsultations }));

const { ForbiddenError } = await import("@/lib/auth/authorize");
const errors = await import("../errors");
const { loadLatestConsultation } = await import("./latest-consultation.loader");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const SECRET = "SECRETO_CLINICO_51d0";

function userWith(...permissions: PermissionKey[]): SessionUser {
  return { id: "u1", name: "Dra. Prueba", email: "vet@test.invalid", active: true, role: { key: "x", name: "X" }, permissions };
}

const summary = {
  id: "c3000000-0000-4000-8000-000000000003",
  status: "CLOSED",
  version: 3,
  attendedAt: new Date("2026-11-24T16:40:00.000Z"),
  closedAt: new Date("2026-11-24T17:20:00.000Z"),
  veterinarian: { id: "vet-a", name: "Dra. A" },
  chiefComplaintPreview: "Control",
  diagnosisPreview: "Sana",
};

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  services.listPatientConsultations.mockResolvedValue({ entries: [summary], nextCursor: "next" });
});

describe("loadLatestConsultation", () => {
  it("queries nothing without consultations:read (patients:read alone is not enough)", async () => {
    await expect(loadLatestConsultation(userWith("patients:read", "patients:write", "queue:manage"), PATIENT)).resolves.toBeNull();
    expect(services.listPatientConsultations).not.toHaveBeenCalled();
  });

  it("reads one history row with the session user", async () => {
    const vet = userWith("patients:read", "consultations:read");
    await expect(loadLatestConsultation(vet, PATIENT)).resolves.toEqual({ kind: "ok", latest: summary });
    expect(services.listPatientConsultations).toHaveBeenCalledWith(vet, { patientId: PATIENT, limit: 1 });
  });

  it("returns null latest for a patient without consultations", async () => {
    services.listPatientConsultations.mockResolvedValue({ entries: [], nextCursor: null });
    await expect(loadLatestConsultation(userWith("consultations:read"), PATIENT)).resolves.toEqual({ kind: "ok", latest: null });
  });

  it.each([
    ["a denied read", new ForbiddenError("consultations:read")],
    ["a missing patient", new errors.ConsultationPatientNotFoundError(PATIENT)],
  ])("turns %s into «unavailable» without logging", async (_label, error) => {
    services.listPatientConsultations.mockRejectedValue(error);
    await expect(loadLatestConsultation(userWith("consultations:read"), PATIENT)).resolves.toEqual({ kind: "unavailable" });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("logs an unexpected failure by class name only, never its message", async () => {
    services.listPatientConsultations.mockRejectedValue(new Error(SECRET));
    await expect(loadLatestConsultation(userWith("consultations:read"), PATIENT)).resolves.toEqual({ kind: "unavailable" });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
  });
});
