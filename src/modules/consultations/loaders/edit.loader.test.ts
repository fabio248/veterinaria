import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const services = vi.hoisted(() => ({ getConsultationById: vi.fn(), getPatientClinicalHeader: vi.fn() }));
vi.mock("../service/consultation.service", () => ({ getConsultationById: services.getConsultationById }));
vi.mock("../service/patient-header.service", () => ({ getPatientClinicalHeader: services.getPatientClinicalHeader }));
// Dynamic expediente: the current form and the record's configurable fields.
const forms = vi.hoisted(() => ({
  form: { versionId: "0d4f2a6e-7b1c-4c8e-9a3d-5e6f7a8b9c0d", definition: { schemaVersion: 1, sections: [] } },
  fields: { values: {}, definition: null, retired: new Map() },
}));
vi.mock("@/modules/forms/service/form-render", () => ({
  loadCurrentForm: vi.fn(async () => forms.form),
  loadRecordForm: vi.fn(async () => forms.form),
  loadRecordFields: vi.fn(async () => forms.fields),
}));


const { ForbiddenError } = await import("@/lib/auth/authorize");
const errors = await import("../errors");
const { loadConsultationEdit } = await import("./edit.loader");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";
const user = { id: "u1", permissions: ["consultations:read", "consultations:write", "patients:read"] } as unknown as SessionUser;
const header = { id: PATIENT, name: "Luna", species: "CAT", breed: null, active: true };
const draft = { id: CONSULTATION, patientId: PATIENT, status: "DRAFT" };

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  services.getConsultationById.mockResolvedValue(draft);
  services.getPatientClinicalHeader.mockResolvedValue(header);
});

describe("loadConsultationEdit", () => {
  it("loads a DRAFT and its patient header with the session user", async () => {
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toEqual({
      kind: "ok",
      consultation: draft,
      patient: header,
      form: forms.form,
      fields: forms.fields,
      visit: null,
    });
    expect(services.getConsultationById).toHaveBeenCalledWith(user, CONSULTATION);
  });

  it("keeps an inactive patient's draft editable", async () => {
    services.getPatientClinicalHeader.mockResolvedValue({ ...header, active: false });
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toMatchObject({ kind: "ok", patient: { active: false } });
  });

  it("returns closed (no form) for a CLOSED consultation, without loading the patient", async () => {
    services.getConsultationById.mockResolvedValue({ ...draft, status: "CLOSED" });
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toEqual({ kind: "closed", consultationId: CONSULTATION });
    expect(services.getPatientClinicalHeader).not.toHaveBeenCalled();
  });

  it.each([
    ["forbidden", new ForbiddenError("consultations:read")],
    ["not-found", new errors.ConsultationNotFoundError(CONSULTATION)], // also deactivated
    ["not-found", new errors.ConsultationValidationError({}, ["La consulta no es un identificador válido."])],
  ])("returns %s without logging", async (kind, error) => {
    services.getConsultationById.mockRejectedValue(error);
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toEqual({ kind });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("returns unexpected with a safe log", async () => {
    services.getConsultationById.mockRejectedValue(new Error("SECRETO"));
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toEqual({ kind: "unexpected" });
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error loading edit", { name: "Error" });
  });

  it("still shows the form when the header fails", async () => {
    services.getPatientClinicalHeader.mockRejectedValue(new ForbiddenError("patients:read"));
    await expect(loadConsultationEdit(user, CONSULTATION)).resolves.toMatchObject({ kind: "ok", patient: null });
  });
});
