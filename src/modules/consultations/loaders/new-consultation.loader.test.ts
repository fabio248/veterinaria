import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const header = vi.hoisted(() => ({ getPatientClinicalHeader: vi.fn() }));
vi.mock("../service/patient-header.service", () => ({ getPatientClinicalHeader: header.getPatientClinicalHeader }));
const repository = vi.hoisted(() => ({ findOpenVisitReasons: vi.fn() }));
vi.mock("../repository/consultation.repository", () => ({ consultationRepository: repository }));

const { ForbiddenError } = await import("@/lib/auth/authorize");
const errors = await import("../errors");
const { loadNewConsultation } = await import("./new-consultation.loader");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const user = { id: "u1", permissions: ["consultations:write", "patients:read"] } as unknown as SessionUser;
const patient = { id: PATIENT, name: "Luna", species: "CAT", breed: null, active: true };

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  header.getPatientClinicalHeader.mockResolvedValue(patient);
  repository.findOpenVisitReasons.mockResolvedValue([]);
});

describe("loadNewConsultation", () => {
  it("loads the patient header, with the session user, and no motivos when nobody is attending", async () => {
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "ok", patient, reasons: [] });
    expect(header.getPatientClinicalHeader).toHaveBeenCalledWith(user, PATIENT);
  });

  it("prefills the motivos of the attendance in progress", async () => {
    repository.findOpenVisitReasons.mockResolvedValue(["VACCINATION", "DEWORMING"]);
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "ok", patient, reasons: ["VACCINATION", "DEWORMING"] });
    expect(repository.findOpenVisitReasons).toHaveBeenCalledWith(PATIENT);
  });

  it("returns inactive (with the header) for a deactivated patient", async () => {
    header.getPatientClinicalHeader.mockResolvedValue({ ...patient, active: false });
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "inactive", patient: { ...patient, active: false } });
  });

  it.each([
    ["forbidden", new ForbiddenError("patients:read")],
    ["patient-not-found", new errors.ConsultationPatientNotFoundError(PATIENT)],
    ["patient-not-found", new errors.ConsultationValidationError({}, ["El paciente no es un identificador válido."])],
  ])("returns %s without logging", async (kind, error) => {
    header.getPatientClinicalHeader.mockRejectedValue(error);
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("returns unexpected with a safe log", async () => {
    header.getPatientClinicalHeader.mockRejectedValue(new Error("SECRETO"));
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "unexpected" });
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error loading new consultation", { name: "Error" });
  });
});
