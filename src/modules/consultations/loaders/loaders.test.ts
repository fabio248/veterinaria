/**
 * Unit tests of the history and detail loaders. Services are mocked: no database.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const services = vi.hoisted(() => ({ listPatientConsultations: vi.fn(), getConsultationById: vi.fn(), getPatientClinicalHeader: vi.fn() }));
vi.mock("../service/consultation.service", () => ({
  listPatientConsultations: services.listPatientConsultations,
  getConsultationById: services.getConsultationById,
}));
vi.mock("../service/patient-header.service", () => ({ getPatientClinicalHeader: services.getPatientClinicalHeader }));

const { Prisma } = await import("@/generated/prisma/client");
const { ForbiddenError } = await import("@/lib/auth/authorize");
const errors = await import("../errors");
const { loadPatientHistory } = await import("./history.loader");
const { loadConsultationDetail } = await import("./detail.loader");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";
const SECRET = "SECRETO_CLINICO_51d0";

function userWith(...permissions: PermissionKey[]): SessionUser {
  return { id: "u1", name: "Dra. Prueba", email: "vet@test.invalid", active: true, role: { key: "x", name: "X" }, permissions };
}
const vet = userWith("patients:read", "consultations:read", "consultations:write");
const reader = userWith("patients:read", "consultations:read");

const header = { id: PATIENT, name: "Luna", species: "CAT", breed: null, active: true };
const page = { entries: [], nextCursor: null };

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  services.getPatientClinicalHeader.mockResolvedValue(header);
  services.listPatientConsultations.mockResolvedValue(page);
  services.getConsultationById.mockResolvedValue({ id: CONSULTATION, patientId: PATIENT, status: "CLOSED" });
});

describe("loadPatientHistory", () => {
  it("loads header and history with the session user and the URL filters", async () => {
    const result = await loadPatientHistory(vet, PATIENT, { estado: "cerradas", cursor: "abc" });
    expect(services.getPatientClinicalHeader).toHaveBeenCalledWith(vet, PATIENT);
    expect(services.listPatientConsultations).toHaveBeenCalledWith(vet, { patientId: PATIENT, status: "CLOSED", cursor: "abc" });
    expect(result).toEqual({ kind: "ok", patientId: PATIENT, patient: header, page, filter: "cerradas", cursor: "abc", canCreate: true });
  });

  it("still shows the history without patients:read: no header, no create offer", async () => {
    services.getPatientClinicalHeader.mockRejectedValue(new ForbiddenError("patients:read"));
    await expect(loadPatientHistory(vet, PATIENT, {})).resolves.toEqual({
      kind: "ok",
      patientId: PATIENT,
      patient: null,
      page,
      filter: "todas",
      cursor: undefined,
      canCreate: false,
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("still reports a missing patient found by the header", async () => {
    services.getPatientClinicalHeader.mockRejectedValue(new errors.ConsultationPatientNotFoundError(PATIENT));
    await expect(loadPatientHistory(vet, PATIENT, {})).resolves.toEqual({ kind: "patient-not-found" });
  });

  it.each([
    [{}, undefined, "todas"],
    [{ estado: "borradores" }, "DRAFT", "borradores"],
    [{ estado: "DRAFT" }, undefined, "todas"], // only the Spanish URL values
    [{ estado: ["cerradas", "borradores"] }, "CLOSED", "cerradas"],
  ])("maps ?estado %j to status %s", async (query, status, filter) => {
    const result = await loadPatientHistory(vet, PATIENT, query);
    expect(services.listPatientConsultations).toHaveBeenCalledWith(vet, { patientId: PATIENT, status, cursor: undefined });
    expect(result).toMatchObject({ filter });
  });

  it("offers creating only for an active patient and a user with consultations:write", async () => {
    await expect(loadPatientHistory(reader, PATIENT, {})).resolves.toMatchObject({ canCreate: false });
    services.getPatientClinicalHeader.mockResolvedValue({ ...header, active: false });
    await expect(loadPatientHistory(vet, PATIENT, {})).resolves.toMatchObject({ kind: "ok", canCreate: false });
  });

  it.each([
    ["forbidden", new ForbiddenError("consultations:read")],
    ["patient-not-found", new errors.ConsultationPatientNotFoundError(PATIENT)],
    ["patient-not-found", new errors.ConsultationValidationError({ patientId: ["El paciente no es un identificador válido."] })],
  ])("returns %s for a known failure, without logging", async (kind, error) => {
    services.listPatientConsultations.mockRejectedValue(error);
    await expect(loadPatientHistory(vet, PATIENT, {})).resolves.toEqual({ kind });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("returns invalid-cursor (with the way back) for a foreign or malformed cursor", async () => {
    services.listPatientConsultations.mockRejectedValue(new errors.ConsultationValidationError({ cursor: ["El cursor de paginación no es válido."] }));
    await expect(loadPatientHistory(vet, PATIENT, { estado: "borradores", cursor: "x" })).resolves.toEqual({
      kind: "invalid-cursor",
      patientId: PATIENT,
      filter: "borradores",
    });
  });

  it("returns unexpected and logs only the class name and Prisma code", async () => {
    services.listPatientConsultations.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(`SELECT … ${SECRET}`, { code: "P1001", clientVersion: "7" }),
    );
    await expect(loadPatientHistory(vet, PATIENT, {})).resolves.toEqual({ kind: "unexpected" });
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error loading history", {
      name: "PrismaClientKnownRequestError",
      code: "P1001",
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
  });
});

describe("loadConsultationDetail", () => {
  it("loads the consultation, then the patient header, with the session user", async () => {
    const result = await loadConsultationDetail(vet, CONSULTATION);
    expect(services.getConsultationById).toHaveBeenCalledWith(vet, CONSULTATION);
    expect(services.getPatientClinicalHeader).toHaveBeenCalledWith(vet, PATIENT);
    expect(result).toMatchObject({ kind: "ok", patient: header });
  });

  it("offers editing only a DRAFT to a user with consultations:write", async () => {
    services.getConsultationById.mockResolvedValue({ id: CONSULTATION, patientId: PATIENT, status: "DRAFT" });
    await expect(loadConsultationDetail(vet, CONSULTATION)).resolves.toMatchObject({ canEdit: true });
    await expect(loadConsultationDetail(reader, CONSULTATION)).resolves.toMatchObject({ canEdit: false });
    services.getConsultationById.mockResolvedValue({ id: CONSULTATION, patientId: PATIENT, status: "CLOSED" });
    await expect(loadConsultationDetail(vet, CONSULTATION)).resolves.toMatchObject({ canEdit: false });
  });

  it.each([
    ["forbidden", new ForbiddenError("consultations:read")],
    ["not-found", new errors.ConsultationNotFoundError(CONSULTATION)],
    ["not-found", new errors.ConsultationValidationError({}, ["La consulta no es un identificador válido."])],
  ])("returns %s without loading the patient", async (kind, error) => {
    services.getConsultationById.mockRejectedValue(error);
    await expect(loadConsultationDetail(vet, CONSULTATION)).resolves.toEqual({ kind });
    expect(services.getPatientClinicalHeader).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("returns unexpected with a safe log", async () => {
    services.getConsultationById.mockRejectedValue(new Error(`timeout ${SECRET}`));
    await expect(loadConsultationDetail(vet, CONSULTATION)).resolves.toEqual({ kind: "unexpected" });
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error loading detail", { name: "Error" });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
  });

  it.each([
    ["no patients:read", new ForbiddenError("patients:read"), false],
    ["patient missing", new errors.ConsultationPatientNotFoundError(PATIENT), false],
    ["unexpected", new Error(`boom ${SECRET}`), true],
  ])("still shows the consultation when the header fails (%s)", async (_label, error, logged) => {
    services.getPatientClinicalHeader.mockRejectedValue(error);
    await expect(loadConsultationDetail(vet, CONSULTATION)).resolves.toMatchObject({ kind: "ok", patient: null });
    expect(consoleError).toHaveBeenCalledTimes(logged ? 1 : 0);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
  });
});
