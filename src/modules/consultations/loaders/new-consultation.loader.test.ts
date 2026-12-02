import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const header = vi.hoisted(() => ({ getPatientClinicalHeader: vi.fn() }));
vi.mock("../service/patient-header.service", () => ({ getPatientClinicalHeader: header.getPatientClinicalHeader }));
// Dynamic expediente: the current form and the record's configurable fields.
const forms = vi.hoisted(() => ({
  form: { versionId: "0d4f2a6e-7b1c-4c8e-9a3d-5e6f7a8b9c0d", definition: { schemaVersion: 1, sections: [] } },
  fields: { values: {}, definition: null, retired: new Map() },
}));
vi.mock("@/modules/forms/service/form-render", () => ({
  loadCurrentForm: vi.fn(async () => forms.form),
  loadRecordFields: vi.fn(async () => forms.fields),
}));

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
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "ok", patient, reasons: [], form: forms.form });
    expect(header.getPatientClinicalHeader).toHaveBeenCalledWith(user, PATIENT);
  });

  it("prefills the motivos of the attendance in progress", async () => {
    repository.findOpenVisitReasons.mockResolvedValue(["VACCINATION", "DEWORMING"]);
    await expect(loadNewConsultation(user, PATIENT)).resolves.toEqual({ kind: "ok", patient, reasons: ["VACCINATION", "DEWORMING"], form: forms.form });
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
