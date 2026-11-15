/**
 * Unit tests of the patient header read. The repository is mocked: no database.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const repository = vi.hoisted(() => ({ findById: vi.fn() }));
vi.mock("../repository/patient-header.repository", () => ({ patientHeaderRepository: repository }));

const { ForbiddenError } = await import("@/lib/auth/authorize");
const { getPatientClinicalHeader } = await import("./patient-header.service");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";

function actorWith(...permissions: PermissionKey[]): SessionUser {
  return { id: "u1", name: "Dra. Prueba", email: "vet@test.invalid", active: true, role: { key: "x", name: "X" }, permissions };
}

const row = { id: PATIENT, name: "Luna", species: "CAT", breed: null, deletedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  repository.findById.mockResolvedValue(row);
});

describe("getPatientClinicalHeader", () => {
  it("returns the minimal header of an active patient", async () => {
    await expect(getPatientClinicalHeader(actorWith("patients:read"), PATIENT)).resolves.toEqual({
      id: PATIENT,
      name: "Luna",
      species: "CAT",
      breed: null,
      active: true,
    });
    expect(repository.findById).toHaveBeenCalledWith(PATIENT);
  });

  it("returns a deactivated patient as inactive (history stays readable)", async () => {
    repository.findById.mockResolvedValue({ ...row, deletedAt: new Date() });
    await expect(getPatientClinicalHeader(actorWith("patients:read"), PATIENT)).resolves.toMatchObject({ active: false });
  });

  it("never exposes deletedAt or other columns", async () => {
    repository.findById.mockResolvedValue({ ...row, deletedAt: new Date(), ownerId: "o1", birthDate: new Date() });
    const header = await getPatientClinicalHeader(actorWith("patients:read"), PATIENT);
    expect(Object.keys(header).sort()).toEqual(["active", "breed", "id", "name", "species"]);
  });

  it("requires patients:read (general patient data), checked before validating or querying", async () => {
    for (const actor of [actorWith(), actorWith("consultations:read", "consultations:write")]) {
      await expect(getPatientClinicalHeader(actor, "not-a-uuid")).rejects.toMatchObject({
        name: "ForbiddenError",
        permission: "patients:read",
      });
    }
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it("does not grant clinical reads: it only checks the general patient permission", async () => {
    await expect(getPatientClinicalHeader(actorWith("patients:read"), PATIENT)).resolves.toBeDefined();
    await expect(getPatientClinicalHeader(actorWith("consultations:read"), PATIENT)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a malformed id without querying", async () => {
    await expect(getPatientClinicalHeader(actorWith("patients:read"), "123")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it("is PATIENT_NOT_FOUND when the patient doesn't exist", async () => {
    repository.findById.mockResolvedValue(null);
    await expect(getPatientClinicalHeader(actorWith("patients:read"), PATIENT)).rejects.toMatchObject({
      code: "PATIENT_NOT_FOUND",
      patientId: PATIENT,
    });
  });

  it("lets unexpected errors through unchanged", async () => {
    const failure = new Error("connection refused");
    repository.findById.mockRejectedValue(failure);
    await expect(getPatientClinicalHeader(actorWith("patients:read"), PATIENT)).rejects.toBe(failure);
  });
});
