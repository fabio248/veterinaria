/**
 * Unit tests of the consultation server actions. They run the real service
 * and schemas; the session (requirePermission), repository, audited helpers
 * and Next.js cache are mocked. No database.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

/** Stand-in for Next's redirect error and unstable_rethrow (which rethrows it). */
const next = vi.hoisted(() => {
  class RedirectSignal extends Error {
    digest = "NEXT_REDIRECT;replace;/iniciar-sesion;307;";
  }
  return {
    RedirectSignal,
    revalidatePath: vi.fn(),
    unstable_rethrow: vi.fn((error: unknown) => {
      if (error instanceof RedirectSignal) throw error;
    }),
  };
});
vi.mock("next/cache", () => ({ revalidatePath: next.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), unstable_rethrow: next.unstable_rethrow }));

const auth = vi.hoisted(() => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/auth/authorize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/authorize")>()),
  requirePermission: auth.requirePermission,
}));

const repository = vi.hoisted(() => ({
  findActiveDetail: vi.fn(),
  findPatientState: vi.fn(),
  listActiveForPatient: vi.fn(),
  lockPatientForShare: vi.fn(),
  lockOpenVisit: vi.fn(),
  hasVisitConsultation: vi.fn(),
  lockForWrite: vi.fn(),
  findEditableFields: vi.fn(),
  findDetailInTx: vi.fn(),
}));
vi.mock("../repository/consultation.repository", () => ({ consultationRepository: repository }));


// The consultation form version (dynamic expediente): an empty published form.
const forms = vi.hoisted(() => ({ version: { id: "0d4f2a6e-7b1c-4c8e-9a3d-5e6f7a8b9c0d", definition: { schemaVersion: 1, sections: [] } } }));
vi.mock("@/modules/forms/service/form.service", () => ({ resolvePublishedVersion: vi.fn(async () => forms.version) }));

const audit = vi.hoisted(() => ({ tx: { fake: "tx" }, runAudited: vi.fn(), auditedCreate: vi.fn(), auditedUpdate: vi.fn() }));
vi.mock("@/lib/audit/audited", () => ({
  runAudited: audit.runAudited,
  auditedCreate: audit.auditedCreate,
  auditedUpdate: audit.auditedUpdate,
}));

const { Prisma } = await import("@/generated/prisma/client");
const { ForbiddenError } = await import("@/lib/auth/authorize");
const { closeConsultationAction, createConsultationDraftAction, getConsultationForEditAction, updateConsultationDraftAction } = await import(
  "./consultation.actions"
);
const { UNEXPECTED_ERROR_MESSAGE } = await import("./action-result");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";
const OTHER_USER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const SECRET = "SECRETO_CLINICO_7f3a";
const SAVED_AT = new Date("2026-11-15T18:00:00.000Z");

function actorWith(...permissions: PermissionKey[]): SessionUser {
  return { id: "vet-session", name: "Dra. Sesión", email: "vet@test.invalid", active: true, role: { key: "x", name: "X" }, permissions };
}
const vet = actorWith("consultations:read", "consultations:write");

/** What the service reads back after a write: full clinical detail. */
function detail(overrides: Record<string, unknown> = {}) {
  return {
    id: CONSULTATION,
    patientId: PATIENT,
    status: "DRAFT",
    version: 2,
    updatedAt: SAVED_AT,
    chiefComplaint: `Vómito ${SECRET}`,
    diagnosis: `Gastritis ${SECRET}`,
    plan: `Dieta ${SECRET}`,
    subjective: SECRET,
    veterinarian: { id: "vet-a", name: "Dra. A" },
    ...overrides,
  };
}

function lockedRow(overrides: Record<string, unknown> = {}) {
  return { id: CONSULTATION, status: "DRAFT", version: 1, deletedAt: null, ...overrides };
}

const storedFields = {
  attendedAt: new Date("2026-11-15T15:00:00.000Z"),
  chiefComplaint: null,
  subjective: null,
  objective: null,
  diagnosis: null,
  plan: null,
  weightKg: null,
  temperatureC: null,
  heartRateBpm: null,
  respiratoryRateRpm: null,
  capillaryRefillSec: null,
  physicalExam: null,
  extraData: null,
};

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  auth.requirePermission.mockResolvedValue(vet);
  repository.lockPatientForShare.mockResolvedValue({ id: PATIENT, deletedAt: null });
  repository.lockOpenVisit.mockResolvedValue(null);
  repository.hasVisitConsultation.mockResolvedValue(false);
  repository.lockForWrite.mockResolvedValue(lockedRow());
  repository.findEditableFields.mockResolvedValue(storedFields);
  repository.findDetailInTx.mockResolvedValue(detail());
  audit.runAudited.mockImplementation((fn: (tx: unknown) => unknown) => fn(audit.tx));
  audit.auditedCreate.mockResolvedValue({ id: CONSULTATION });
  audit.auditedUpdate.mockResolvedValue({ id: CONSULTATION });
});

const RECEIPT_KEYS = ["id", "patientId", "savedAt", "status", "version"];

describe("session and permission", () => {
  it.each([
    ["create", () => createConsultationDraftAction({ patientId: PATIENT })],
    ["update", () => updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" })],
    ["close", () => closeConsultationAction({ id: CONSULTATION, expectedVersion: 1 })],
  ])("%s checks consultations:write on the server session first", async (_label, run) => {
    await run();
    expect(auth.requirePermission).toHaveBeenCalledWith("consultations:write");
    expect(auth.requirePermission.mock.invocationCallOrder[0]).toBeLessThan(audit.runAudited.mock.invocationCallOrder[0] ?? Infinity);
  });

  it("returns FORBIDDEN without touching the service when the permission is missing", async () => {
    auth.requirePermission.mockRejectedValue(new ForbiddenError("consultations:write"));
    await expect(createConsultationDraftAction({ patientId: PATIENT })).resolves.toEqual({
      ok: false,
      code: "FORBIDDEN",
      message: "No tienes permiso para realizar esta acción con consultas.",
    });
    expect(audit.runAudited).not.toHaveBeenCalled();
    expect(next.revalidatePath).not.toHaveBeenCalled();
  });

  it("rethrows the login redirect when there is no session", async () => {
    auth.requirePermission.mockRejectedValue(new next.RedirectSignal("NEXT_REDIRECT"));
    await expect(updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" })).rejects.toBeInstanceOf(
      next.RedirectSignal,
    );
    expect(audit.runAudited).not.toHaveBeenCalled();
  });

  it.each([
    ["create", () => createConsultationDraftAction({ patientId: PATIENT })],
    ["update", () => updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" })],
    ["close", () => closeConsultationAction({ id: CONSULTATION, expectedVersion: 1 })],
  ])("%s returns FORBIDDEN without writing for a user with write but without read", async (_label, run) => {
    auth.requirePermission.mockResolvedValue(actorWith("consultations:write"));
    await expect(run()).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(audit.runAudited).not.toHaveBeenCalled();
  });

  it("returns FORBIDDEN if the service's own check fails (permission changed mid-request)", async () => {
    auth.requirePermission.mockResolvedValue(actorWith("consultations:read"));
    await expect(createConsultationDraftAction({ patientId: PATIENT })).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("identity comes from the session, never from the client", () => {
  it("creates the draft with the session user as responsible veterinarian", async () => {
    await createConsultationDraftAction({ patientId: PATIENT });
    expect(audit.auditedCreate).toHaveBeenCalledWith(
      audit.tx,
      { actor: vet },
      "Consultation",
      expect.objectContaining({ veterinarianId: vet.id }),
    );
  });

  it.each(["actorId", "veterinarianId", "createdById", "updatedById"])(
    "rejects %s in create, update and close without writing",
    async (field) => {
      const spoof = { [field]: OTHER_USER };
      for (const result of [
        await createConsultationDraftAction({ patientId: PATIENT, ...spoof }),
        await updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x", ...spoof }),
        await closeConsultationAction({ id: CONSULTATION, expectedVersion: 1, ...spoof }),
      ]) {
        expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
        expect(JSON.stringify(result)).not.toContain(OTHER_USER);
      }
      expect(audit.runAudited).not.toHaveBeenCalled();
    },
  );
});

describe("successful writes", () => {
  it("create returns a minimal receipt without clinical data and revalidates the history", async () => {
    repository.findDetailInTx.mockResolvedValue(detail({ version: 1 }));
    const result = await createConsultationDraftAction({ patientId: PATIENT, chiefComplaint: `Vómito ${SECRET}` });
    expect(result).toEqual({
      ok: true,
      data: { id: CONSULTATION, patientId: PATIENT, status: "DRAFT", version: 1, savedAt: SAVED_AT.toISOString() },
      viewRefreshed: true,
    });
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(next.revalidatePath.mock.calls).toEqual([[`/consultas/paciente/${PATIENT}`]]);
  });

  it("update forwards expectedVersion, returns the new version and revalidates history, detail and edit", async () => {
    const result = await updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "Control" });
    expect(audit.auditedUpdate).toHaveBeenCalledWith(audit.tx, { actor: vet }, "Consultation", CONSULTATION, { plan: "Control" }, {
      expectedVersion: 1,
    });
    expect(result).toMatchObject({ ok: true, data: { version: 2, status: "DRAFT" } });
    expect(Object.keys((result as { data: object }).data).sort()).toEqual(RECEIPT_KEYS);
    expect(next.revalidatePath.mock.calls.flat()).toEqual([
      `/consultas/paciente/${PATIENT}`,
      `/consultas/${CONSULTATION}`,
      `/consultas/${CONSULTATION}/editar`,
    ]);
  });

  it("close saves the last changes and closes in one call", async () => {
    // The closing rule reads the stored fields of the locked row (findEditableFields).
    repository.findEditableFields.mockResolvedValue({ ...storedFields, chiefComplaint: "Vómito" });
    repository.findDetailInTx.mockResolvedValue(detail({ status: "CLOSED" }));
    const result = await closeConsultationAction({ id: CONSULTATION, expectedVersion: 1, diagnosis: "Provisional", plan: "Control" });
    expect(audit.auditedUpdate).toHaveBeenCalledTimes(1);
    expect(audit.auditedUpdate.mock.calls[0][4]).toMatchObject({ diagnosis: "Provisional", plan: "Control", status: "CLOSED" });
    expect(result).toMatchObject({ ok: true, data: { status: "CLOSED" } });
  });

  it("normalizes typed vital signs (comma or dot) before the service validates", async () => {
    await createConsultationDraftAction({ patientId: PATIENT, weightKg: "4,2", temperatureC: "38.9", heartRateBpm: "120", respiratoryRateRpm: "" });
    expect(audit.auditedCreate.mock.calls[0][3]).toMatchObject({ weightKg: 4.2, temperatureC: 38.9, heartRateBpm: 120, respiratoryRateRpm: null });
  });

  it("reports unparseable vital signs with the schema's message", async () => {
    const result = await createConsultationDraftAction({ patientId: PATIENT, weightKg: "cuatro" });
    expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT", fieldErrors: { weightKg: ["El peso debe ser un número."] } });
  });

  it.each([
    ["create", () => createConsultationDraftAction({ patientId: PATIENT }), () => audit.auditedCreate],
    ["update", () => updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" }), () => audit.auditedUpdate],
  ])(
    "%s: a revalidation failure after the commit is success with viewRefreshed false, and never a second write",
    async (operation, run, writer) => {
      next.revalidatePath.mockImplementationOnce(() => {
        throw new Error(`revalidation failed ${SECRET}`);
      });
      const result = await run();
      expect(result).toMatchObject({ ok: true, viewRefreshed: false, data: { id: CONSULTATION } });
      expect(writer()).toHaveBeenCalledTimes(1);
      expect(audit.runAudited).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith("[consultations] revalidation failed", { operation, name: "Error" });
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
    },
  );

  it("reports viewRefreshed true when revalidation succeeds", async () => {
    await expect(updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" })).resolves.toMatchObject({
      ok: true,
      viewRefreshed: true,
    });
  });

  it("a STALE_VERSION failure carries no field values, so nothing the client holds is replaced", async () => {
    repository.lockForWrite.mockResolvedValue(lockedRow({ version: 2 }));
    const result = await updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: `Plan local ${SECRET}` });
    expect(Object.keys(result).sort()).toEqual(["code", "currentVersion", "expectedVersion", "message", "ok"]);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });
});

describe("domain failures", () => {
  it("STALE_VERSION carries both versions and writes nothing (the UI keeps its local values)", async () => {
    repository.lockForWrite.mockResolvedValue(lockedRow({ version: 4 }));
    await expect(updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 3, plan: "x" })).resolves.toEqual({
      ok: false,
      code: "STALE_VERSION",
      message: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
      expectedVersion: 3,
      currentVersion: 4,
    });
    expect(audit.auditedUpdate).not.toHaveBeenCalled();
    expect(next.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["CLOSED", lockedRow({ status: "CLOSED" })],
    ["DEACTIVATED", lockedRow({ deletedAt: new Date() })],
    ["NOT_FOUND", null],
  ])("update returns %s", async (code, row) => {
    repository.lockForWrite.mockResolvedValue(row);
    await expect(updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" })).resolves.toMatchObject({
      ok: false,
      code,
    });
  });

  it.each([
    ["PATIENT_NOT_FOUND", null],
    ["PATIENT_INACTIVE", { id: PATIENT, deletedAt: new Date() }],
  ])("create returns %s", async (code, patient) => {
    repository.lockPatientForShare.mockResolvedValue(patient);
    await expect(createConsultationDraftAction({ patientId: PATIENT })).resolves.toMatchObject({ ok: false, code });
  });

  it("close returns the missing required fields", async () => {
    await expect(closeConsultationAction({ id: CONSULTATION, expectedVersion: 1 })).resolves.toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: {
        chiefComplaint: ["Escribe el motivo de consulta para cerrarla."],
        diagnosis: ["Escribe el diagnóstico para cerrar la consulta (puede ser provisional)."],
        plan: ["Escribe el plan para cerrar la consulta (puede ser provisional)."],
      },
    });
  });
});

describe("unexpected errors", () => {
  it("return a generic message and log only the class name and Prisma code", async () => {
    repository.lockForWrite.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(`Invalid value "${SECRET}" in UPDATE "consultations"`, {
        code: "P2000",
        clientVersion: "7",
        meta: { column: SECRET },
      }),
    );
    const result = await updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: `Plan ${SECRET}` });

    expect(result).toEqual({ ok: false, code: "UNEXPECTED", message: UNEXPECTED_ERROR_MESSAGE });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error", {
      operation: "update",
      name: "PrismaClientKnownRequestError",
      code: "P2000",
    });
    const exposed = JSON.stringify([result, consoleError.mock.calls]);
    for (const leaked of [SECRET, "UPDATE", "Invalid value"]) expect(exposed).not.toContain(leaked);
  });

  it("never log anything on known failures", async () => {
    repository.lockForWrite.mockResolvedValue(lockedRow({ version: 9 }));
    await updateConsultationDraftAction({ id: CONSULTATION, expectedVersion: 1, plan: "x" });
    await createConsultationDraftAction({ patientId: "no-uuid" });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe("getConsultationForEditAction (read for an explicit reload)", () => {
  it("checks consultations:read on the session and returns the current detail", async () => {
    const current = detail({ version: 5, plan: "Plan guardado por otra persona" });
    repository.findActiveDetail.mockResolvedValue(current);
    await expect(getConsultationForEditAction(CONSULTATION)).resolves.toEqual({ ok: true, data: current });
    expect(auth.requirePermission).toHaveBeenCalledWith("consultations:read");
    expect(audit.runAudited).not.toHaveBeenCalled(); // never writes
  });

  it("returns FORBIDDEN, NOT_FOUND (also deactivated) and INVALID_INPUT as safe failures", async () => {
    auth.requirePermission.mockRejectedValueOnce(new ForbiddenError("consultations:read"));
    await expect(getConsultationForEditAction(CONSULTATION)).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    repository.findActiveDetail.mockResolvedValue(null);
    await expect(getConsultationForEditAction(CONSULTATION)).resolves.toMatchObject({ ok: false, code: "NOT_FOUND" });
    await expect(getConsultationForEditAction("no-uuid")).resolves.toMatchObject({ ok: false, code: "INVALID_INPUT" });
  });

  it("rethrows the login redirect", async () => {
    auth.requirePermission.mockRejectedValueOnce(new next.RedirectSignal("NEXT_REDIRECT"));
    await expect(getConsultationForEditAction(CONSULTATION)).rejects.toBeInstanceOf(next.RedirectSignal);
  });

  it("returns a generic failure for unexpected errors and logs only class name / Prisma code", async () => {
    repository.findActiveDetail.mockRejectedValue(new Prisma.PrismaClientKnownRequestError(`SELECT ${SECRET}`, { code: "P1001", clientVersion: "7" }));
    const result = await getConsultationForEditAction(CONSULTATION);
    expect(result).toEqual({ ok: false, code: "UNEXPECTED", message: UNEXPECTED_ERROR_MESSAGE });
    expect(consoleError).toHaveBeenCalledWith("[consultations] unexpected error", { operation: "read", name: "PrismaClientKnownRequestError", code: "P1001" });
    expect(JSON.stringify([result, consoleError.mock.calls])).not.toContain(SECRET);
  });
});
