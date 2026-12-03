/**
 * Unit tests of the read services. The repository is mocked: no database.
 * Checks authorization order, error translation, cursor handling and DTOs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLE_DEFAULTS, ROLE_KEYS } from "@/lib/auth/permissions";
import type { PermissionKey, RoleKey, SessionUser } from "@/lib/auth/types";
import { CONSULTATION_PERMISSIONS, CONSULTATION_PREVIEW_LENGTH } from "../constants";
import { ConsultationPatientNotFoundError, ConsultationValidationError } from "../errors";
import { decodeConsultationCursor, encodeConsultationCursor } from "../schema/consultation.schema";
import type { ConsultationSummarySource } from "../types";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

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

/** The audited helpers, replaced: runAudited just runs the callback with a fake tx. */

// The consultation form version (dynamic expediente): an empty published form.
const forms = vi.hoisted(() => ({ version: { id: "0d4f2a6e-7b1c-4c8e-9a3d-5e6f7a8b9c0d", definition: { schemaVersion: 1, sections: [] } } }));
vi.mock("@/modules/forms/service/form.service", () => ({ resolvePublishedVersion: vi.fn(async () => forms.version) }));

const audit = vi.hoisted(() => ({
  tx: { fake: "tx" },
  runAudited: vi.fn(),
  auditedCreate: vi.fn(),
  auditedUpdate: vi.fn(),
}));
vi.mock("@/lib/audit/audited", () => ({
  runAudited: audit.runAudited,
  auditedCreate: audit.auditedCreate,
  auditedUpdate: audit.auditedUpdate,
}));

const { Prisma } = await import("@/generated/prisma/client");
const { StaleVersionError } = await import("@/lib/audit/errors");
const { ForbiddenError } = await import("@/lib/auth/authorize");
const { closeConsultation, createConsultationDraft, getConsultationById, listPatientConsultations, updateConsultationDraft } =
  await import("./consultation.service");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

function actorWith(...permissions: PermissionKey[]): SessionUser {
  return {
    id: "user-1",
    name: "Dra. Prueba",
    email: "vet@test.invalid",
    active: true,
    role: { key: "medico_veterinario", name: "Médico veterinario" },
    permissions,
  };
}

const reader = actorWith("consultations:read");

function summaryRow(overrides: Partial<ConsultationSummarySource> = {}): ConsultationSummarySource {
  return {
    id: CONSULTATION,
    status: "DRAFT",
    version: 1,
    attendedAt: new Date("2026-01-10T15:30:00.000Z"),
    closedAt: null,
    chiefComplaint: "Vómito",
    diagnosis: null,
    veterinarian: { id: "user-1", name: "Dra. Prueba" },
    ...overrides,
  };
}

const DETAIL = { id: CONSULTATION, marker: "detail" };

beforeEach(() => {
  vi.resetAllMocks(); // also drops unconsumed mockResolvedValueOnce queues
  repository.findPatientState.mockResolvedValue({ id: PATIENT, deletedAt: null });
  repository.listActiveForPatient.mockResolvedValue([]);
  repository.lockPatientForShare.mockResolvedValue({ id: PATIENT, deletedAt: null });
  repository.lockOpenVisit.mockResolvedValue(null);
  repository.hasVisitConsultation.mockResolvedValue(false);
  repository.lockForWrite.mockResolvedValue(lockedRow());
  repository.findEditableFields.mockResolvedValue(storedFields());
  repository.findDetailInTx.mockResolvedValue(DETAIL);
  audit.runAudited.mockImplementation((fn: (tx: unknown) => unknown) => fn(audit.tx));
  audit.auditedCreate.mockResolvedValue({ id: CONSULTATION });
  audit.auditedUpdate.mockResolvedValue({ id: CONSULTATION });
});

/** The state lockForWrite returns: an active DRAFT at version 3 by default. */
function lockedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: CONSULTATION,
    status: "DRAFT",
    version: 3,
    deletedAt: null,
    ...overrides,
  };
}

/** What findEditableFields returns: an empty draft by default. */
function storedFields(overrides: Record<string, unknown> = {}) {
  return {
    attendedAt: new Date("2026-01-10T15:30:00.000Z"),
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
    ...overrides,
  };
}

const writer = actorWith("consultations:read", "consultations:write");

describe("authorization (checked before any database access)", () => {
  it.each([
    ["no permissions", actorWith()],
    ["write-only", actorWith("consultations:write")],
    ["unrelated permissions", actorWith("users:manage", "audit:read", "patients:write")],
    ["patients:read only", actorWith("patients:read")],
    ["general patient permissions only", actorWith("patients:read", "patients:write", "queue:manage")],
  ])("denies reads to an actor with %s", async (_label, actor) => {
    await expect(getConsultationById(actor, CONSULTATION)).rejects.toMatchObject({
      name: "ForbiddenError",
      permission: "consultations:read",
    });
    await expect(listPatientConsultations(actor, { patientId: PATIENT })).rejects.toMatchObject({
      name: "ForbiddenError",
      permission: "consultations:read",
    });
    expect(repository.findActiveDetail).not.toHaveBeenCalled();
    expect(repository.findPatientState).not.toHaveBeenCalled();
    expect(repository.listActiveForPatient).not.toHaveBeenCalled();
  });

  it("checks the permission before validating input", async () => {
    await expect(getConsultationById(actorWith(), "not-a-uuid")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("ignores the role key: permissions decide", async () => {
    const adminWithoutRead = { ...actorWith("patients:read"), role: { key: "admin", name: "Administración" } };
    await expect(getConsultationById(adminWithoutRead, CONSULTATION)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("the module checks consultations:read and consultations:write", () => {
    expect(CONSULTATION_PERMISSIONS).toEqual({ read: "consultations:read", write: "consultations:write" });
  });
});

describe("clinical permissions of the default roles", () => {
  /** An actor with exactly the permissions a seeded role gets. */
  function actorForRole(key: RoleKey): SessionUser {
    return { ...actorWith(...ROLE_DEFAULTS[key].permissions), role: { key, name: ROLE_DEFAULTS[key].name } };
  }

  it("grants consultations:read and consultations:write to admin and medico_veterinario", () => {
    for (const key of ["admin", "medico_veterinario"] as const) {
      expect(ROLE_DEFAULTS[key].permissions).toEqual(expect.arrayContaining(["consultations:read", "consultations:write"]));
    }
  });

  it("only grants consultations:read to roles that also write consultations (clinical roles)", () => {
    for (const key of ROLE_KEYS) {
      const permissions = ROLE_DEFAULTS[key].permissions;
      if (permissions.includes("consultations:read")) expect(permissions).toContain("consultations:write");
    }
  });

  it.each(["admin", "medico_veterinario"] as const)("%s can read history and detail", async (key) => {
    const actor = actorForRole(key);
    const detail = { id: CONSULTATION, status: "DRAFT" };
    repository.findActiveDetail.mockResolvedValue(detail);
    repository.listActiveForPatient.mockResolvedValue([summaryRow()]);

    await expect(getConsultationById(actor, CONSULTATION)).resolves.toBe(detail);
    await expect(listPatientConsultations(actor, { patientId: PATIENT })).resolves.toMatchObject({
      entries: [{ id: CONSULTATION }],
    });
  });
});

describe("getConsultationById", () => {
  it("returns the active consultation", async () => {
    const detail = { id: CONSULTATION, status: "DRAFT" };
    repository.findActiveDetail.mockResolvedValue(detail);
    await expect(getConsultationById(reader, CONSULTATION)).resolves.toBe(detail);
    expect(repository.findActiveDetail).toHaveBeenCalledWith(CONSULTATION);
  });

  it("is NOT_FOUND when the repository finds no active row (missing or deactivated)", async () => {
    repository.findActiveDetail.mockResolvedValue(null);
    await expect(getConsultationById(reader, CONSULTATION)).rejects.toMatchObject({
      code: "NOT_FOUND",
      consultationId: CONSULTATION,
    });
  });

  it("rejects an invalid id without querying", async () => {
    await expect(getConsultationById(reader, "123")).rejects.toBeInstanceOf(ConsultationValidationError);
    expect(repository.findActiveDetail).not.toHaveBeenCalled();
  });

  it("lets unexpected errors through unchanged (no false NOT_FOUND)", async () => {
    const failure = new Error("connection refused");
    repository.findActiveDetail.mockRejectedValue(failure);
    await expect(getConsultationById(reader, CONSULTATION)).rejects.toBe(failure);
  });
});

describe("listPatientConsultations", () => {
  it("queries with the validated filters and limit + 1", async () => {
    await listPatientConsultations(reader, { patientId: PATIENT, status: "CLOSED", limit: 5 });
    expect(repository.listActiveForPatient).toHaveBeenCalledWith({ patientId: PATIENT, status: "CLOSED", after: undefined, take: 6 });
  });

  it("defaults to 20 per page and both statuses", async () => {
    await listPatientConsultations(reader, { patientId: PATIENT });
    expect(repository.listActiveForPatient).toHaveBeenCalledWith({ patientId: PATIENT, status: undefined, after: undefined, take: 21 });
  });

  it("is PATIENT_NOT_FOUND when the patient doesn't exist", async () => {
    repository.findPatientState.mockResolvedValue(null);
    await expect(listPatientConsultations(reader, { patientId: PATIENT })).rejects.toBeInstanceOf(ConsultationPatientNotFoundError);
  });

  it("lists a deactivated patient's history", async () => {
    repository.findPatientState.mockResolvedValue({ id: PATIENT, deletedAt: new Date() });
    repository.listActiveForPatient.mockResolvedValue([summaryRow()]);
    await expect(listPatientConsultations(reader, { patientId: PATIENT })).resolves.toMatchObject({ entries: [{ id: CONSULTATION }] });
  });

  it("returns no cursor on the last page", async () => {
    repository.listActiveForPatient.mockResolvedValue([summaryRow()]);
    await expect(listPatientConsultations(reader, { patientId: PATIENT, limit: 1 })).resolves.toMatchObject({ nextCursor: null });
  });

  it("returns a cursor bound to the patient and filter, positioned at the last row shown", async () => {
    const rows = [
      summaryRow({ id: "c3000000-0000-4000-8000-000000000000", attendedAt: new Date("2026-03-01T00:00:00Z") }),
      summaryRow({ id: "c2000000-0000-4000-8000-000000000000", attendedAt: new Date("2026-02-01T00:00:00Z") }),
      summaryRow({ id: "c1000000-0000-4000-8000-000000000000", attendedAt: new Date("2026-01-01T00:00:00Z") }),
    ];
    repository.listActiveForPatient.mockResolvedValue(rows);
    const page = await listPatientConsultations(reader, { patientId: PATIENT, status: "DRAFT", limit: 2 });
    expect(page.entries.map((e) => e.id)).toEqual([rows[0].id, rows[1].id]);
    expect(decodeConsultationCursor(page.nextCursor!)).toEqual({
      attendedAt: rows[1].attendedAt,
      id: rows[1].id,
      patientId: PATIENT,
      status: "DRAFT",
    });
  });

  it("passes the decoded position of a valid cursor", async () => {
    const position = { attendedAt: new Date("2026-02-01T00:00:00Z"), id: CONSULTATION };
    const cursor = encodeConsultationCursor(position, { patientId: PATIENT, status: null });
    await listPatientConsultations(reader, { patientId: PATIENT, cursor });
    expect(repository.listActiveForPatient).toHaveBeenCalledWith(expect.objectContaining({ after: position }));
  });

  it("rejects a cursor from another patient or filter without querying", async () => {
    const position = { attendedAt: new Date("2026-02-01T00:00:00Z"), id: CONSULTATION };
    const otherPatient = encodeConsultationCursor(position, { patientId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", status: null });
    const otherFilter = encodeConsultationCursor(position, { patientId: PATIENT, status: "CLOSED" });
    await expect(listPatientConsultations(reader, { patientId: PATIENT, cursor: otherPatient })).rejects.toBeInstanceOf(
      ConsultationValidationError,
    );
    await expect(listPatientConsultations(reader, { patientId: PATIENT, cursor: otherFilter, status: "DRAFT" })).rejects.toBeInstanceOf(
      ConsultationValidationError,
    );
    expect(repository.listActiveForPatient).not.toHaveBeenCalled();
  });

  it("returns summaries with short previews instead of full clinical text", async () => {
    const longText = "Paciente con historia prolongada. ".repeat(50);
    repository.listActiveForPatient.mockResolvedValue([summaryRow({ chiefComplaint: longText, diagnosis: "Otitis" })]);
    const [entry] = (await listPatientConsultations(reader, { patientId: PATIENT })).entries;

    expect(Object.keys(entry).sort()).toEqual(
      ["attendedAt", "chiefComplaintPreview", "closedAt", "diagnosisPreview", "id", "status", "veterinarian", "version"].sort(),
    );
    expect(Array.from(entry.chiefComplaintPreview!).length).toBeLessThanOrEqual(CONSULTATION_PREVIEW_LENGTH + 1);
    expect(entry.chiefComplaintPreview!.endsWith("…")).toBe(true);
    expect(entry.diagnosisPreview).toBe("Otitis");
  });

  it("cuts previews by characters, never splitting an emoji or accent", async () => {
    const text = "🐾".repeat(CONSULTATION_PREVIEW_LENGTH + 10);
    repository.listActiveForPatient.mockResolvedValue([summaryRow({ chiefComplaint: text })]);
    const [entry] = (await listPatientConsultations(reader, { patientId: PATIENT })).entries;
    expect(entry.chiefComplaintPreview).toBe(`${"🐾".repeat(CONSULTATION_PREVIEW_LENGTH)}…`);
  });

  it.each([
    ["a ZWJ emoji sequence", "🐕‍🦺"],
    ["a decomposed accent", "e\u0301"],
  ])("keeps %s whole when it falls on the cut", async (_label, grapheme) => {
    const text = `${"a".repeat(CONSULTATION_PREVIEW_LENGTH - 1)}${grapheme}${"b".repeat(10)}`;
    repository.listActiveForPatient.mockResolvedValue([summaryRow({ chiefComplaint: text })]);
    const [entry] = (await listPatientConsultations(reader, { patientId: PATIENT })).entries;
    expect(entry.chiefComplaintPreview).toBe(`${"a".repeat(CONSULTATION_PREVIEW_LENGTH - 1)}${grapheme}…`);
  });
});

describe("write authorization (checked before validation, transaction or database)", () => {
  const reads = actorWith("consultations:read", "patients:read", "patients:write");
  it.each([
    ["create", () => createConsultationDraft(reads, { patientId: PATIENT })],
    ["update", () => updateConsultationDraft(reads, { id: CONSULTATION, expectedVersion: 1, plan: "x" })],
    ["close", () => closeConsultation(reads, { id: CONSULTATION, expectedVersion: 1 })],
    ["create with invalid input", () => createConsultationDraft(actorWith(), { nonsense: true })],
  ])("%s without consultations:write is forbidden", async (_label, run) => {
    await expect(run()).rejects.toMatchObject({ name: "ForbiddenError", permission: "consultations:write" });
    expect(audit.runAudited).not.toHaveBeenCalled();
    expect(repository.lockPatientForShare).not.toHaveBeenCalled();
    expect(repository.lockForWrite).not.toHaveBeenCalled();
  });

  const writeOnly = actorWith("consultations:write", "patients:read", "patients:write");
  it.each([
    ["create", () => createConsultationDraft(writeOnly, { patientId: PATIENT })],
    ["update", () => updateConsultationDraft(writeOnly, { id: CONSULTATION, expectedVersion: 1, plan: "x" })],
    ["close", () => closeConsultation(writeOnly, { id: CONSULTATION, expectedVersion: 1 })],
  ])("%s without consultations:read is forbidden (writes return the full clinical record)", async (_label, run) => {
    await expect(run()).rejects.toMatchObject({ name: "ForbiddenError", permission: "consultations:read" });
    expect(audit.runAudited).not.toHaveBeenCalled();
    expect(repository.findDetailInTx).not.toHaveBeenCalled();
  });

  it("rejects invalid input before opening a transaction", async () => {
    await expect(createConsultationDraft(writer, { patientId: PATIENT, veterinarianId: "someone-else" })).rejects.toBeInstanceOf(
      ConsultationValidationError,
    );
    await expect(updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3 })).rejects.toMatchObject({
      formErrors: ["No hay cambios para guardar."],
    });
    await expect(
      closeConsultation(writer, { id: CONSULTATION, closedAt: "2020-01-01T00:00:00Z", expectedVersion: 3 }),
    ).rejects.toBeInstanceOf(ConsultationValidationError);
    expect(audit.runAudited).not.toHaveBeenCalled();
  });
});

describe("identity can't be supplied by the client", () => {
  const OTHER_USER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const IDENTITY_FIELDS = ["veterinarianId", "createdById", "updatedById", "patientId"] as const;

  it.each(IDENTITY_FIELDS)("rejects %s on create, update and close, before any transaction", async (field) => {
    const spoof = { [field]: OTHER_USER };
    if (field !== "patientId") {
      await expect(createConsultationDraft(writer, { patientId: PATIENT, ...spoof })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      });
    }
    await expect(
      updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, plan: "x", ...spoof }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3, ...spoof })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect(audit.runAudited).not.toHaveBeenCalled();
    expect(audit.auditedCreate).not.toHaveBeenCalled();
    expect(audit.auditedUpdate).not.toHaveBeenCalled();
  });

  it("names the rejected field without echoing the submitted value", async () => {
    const error = await updateConsultationDraft(writer, {
      id: CONSULTATION,
      expectedVersion: 3,
      plan: "x",
      veterinarianId: OTHER_USER,
    }).catch((e: unknown) => e);
    expect(JSON.stringify(error)).not.toContain(OTHER_USER);
    expect((error as ConsultationValidationError).formErrors.join(" ")).toContain("veterinarianId");
  });
});

describe("collaborative editing: the session actor is recorded, the identity never written", () => {
  const vetB = { ...actorWith("consultations:read", "consultations:write"), id: "user-b", name: "Dr. B" };
  const complete = { chiefComplaint: "Vómito", diagnosis: "Gastritis (provisional)", plan: "Dieta blanda" };

  function writtenData() {
    expect(audit.auditedUpdate).toHaveBeenCalledTimes(1);
    const [, ctx, model, id, data] = audit.auditedUpdate.mock.calls[0];
    expect(ctx).toEqual({ actor: vetB });
    expect(model).toBe("Consultation");
    expect(id).toBe(CONSULTATION);
    return data as Record<string, unknown>;
  }

  it("another vet's update is written as that vet, without identity fields", async () => {
    await updateConsultationDraft(vetB, { id: CONSULTATION, expectedVersion: 3, plan: "Control en 7 días" });
    const data = writtenData();
    expect(data).toEqual({ plan: "Control en 7 días" });
    for (const field of ["veterinarianId", "patientId", "createdById", "createdAt", "updatedById"]) {
      expect(data).not.toHaveProperty(field);
    }
  });

  it("another vet's close is written as that vet, without identity fields", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields(complete));
    await closeConsultation(vetB, { id: CONSULTATION, expectedVersion: 3 });
    const data = writtenData();
    expect(data).toMatchObject({ status: "CLOSED" });
    for (const field of ["veterinarianId", "patientId", "createdById", "createdAt", "updatedById"]) {
      expect(data).not.toHaveProperty(field);
    }
  });

  it("is not restricted to the responsible veterinarian", async () => {
    // The locked row belongs to someone else; nothing in the service compares owners.
    repository.lockForWrite.mockResolvedValueOnce({ ...lockedRow(), veterinarianId: "user-a" });
    await expect(
      updateConsultationDraft(vetB, { id: CONSULTATION, expectedVersion: 3, plan: "x" }),
    ).resolves.toBe(DETAIL);
  });
});

describe("createConsultationDraft", () => {
  it("creates an empty DRAFT owned by the actor, with service-set fields", async () => {
    await expect(createConsultationDraft(writer, { patientId: PATIENT })).resolves.toBe(DETAIL);
    expect(repository.lockPatientForShare).toHaveBeenCalledWith(audit.tx, PATIENT);
    expect(audit.auditedCreate).toHaveBeenCalledWith(audit.tx, { actor: writer }, "Consultation", {
      patientId: PATIENT,
      visitId: null,
      veterinarianId: writer.id,
      status: "DRAFT",
      clinicalDataVersion: 1,
      // Dynamic expediente: the form version it is captured with; no queue visit.
      formVersionId: forms.version.id,
    });
    expect(repository.findDetailInTx).toHaveBeenCalledWith(audit.tx, CONSULTATION);
  });

  it("passes partial clinical data, storing cleared JSON sections as SQL NULL", async () => {
    await createConsultationDraft(writer, {
      patientId: PATIENT,
      chiefComplaint: "Tos",
      weightKg: 3.1,
      physicalExam: { respiratorio: { status: "abnormal", notes: "Sibilancias" } },
      extraData: null,
      subjective: "  ",
    });
    const data = audit.auditedCreate.mock.calls[0][3];
    expect(data).toMatchObject({
      chiefComplaint: "Tos",
      weightKg: 3.1,
      physicalExam: { respiratorio: { status: "abnormal", notes: "Sibilancias" } },
      subjective: null,
    });
    expect(data.extraData).toBe(Prisma.DbNull);
    expect(data).not.toHaveProperty("plan");
  });

  it("is PATIENT_NOT_FOUND / PATIENT_INACTIVE without creating", async () => {
    repository.lockPatientForShare.mockResolvedValueOnce(null);
    await expect(createConsultationDraft(writer, { patientId: PATIENT })).rejects.toBeInstanceOf(ConsultationPatientNotFoundError);
    repository.lockPatientForShare.mockResolvedValueOnce({ id: PATIENT, deletedAt: new Date() });
    await expect(createConsultationDraft(writer, { patientId: PATIENT })).rejects.toMatchObject({ code: "PATIENT_INACTIVE" });
    expect(audit.auditedCreate).not.toHaveBeenCalled();
  });

  it("lets unexpected database errors through unchanged", async () => {
    const failure = new Error("connection reset");
    audit.auditedCreate.mockRejectedValueOnce(failure);
    await expect(createConsultationDraft(writer, { patientId: PATIENT })).rejects.toBe(failure);
  });
});

describe("updateConsultationDraft", () => {
  it("writes only the fields that differ from the stored ones, at the expected version", async () => {
    repository.findEditableFields.mockResolvedValueOnce(
      storedFields({ diagnosis: "Otitis", physicalExam: { piel: { status: "normal" } }, weightKg: 4 }),
    );
    await expect(
      updateConsultationDraft(writer, {
        id: CONSULTATION,
        expectedVersion: 3,
        diagnosis: null, // clears a stored value: change
        heartRateBpm: 110, // null -> 110: change
        physicalExam: null, // clears: change
        weightKg: 4, // identical: dropped
        plan: null, // already null: dropped
      }),
    ).resolves.toBe(DETAIL);
    expect(repository.lockForWrite).toHaveBeenCalledWith(audit.tx, CONSULTATION);
    expect(audit.auditedUpdate).toHaveBeenCalledWith(
      audit.tx,
      { actor: writer },
      "Consultation",
      CONSULTATION,
      { diagnosis: null, heartRateBpm: 110, physicalExam: Prisma.DbNull },
      { expectedVersion: 3 },
    );
  });

  it("reads the stored fields only after taking the lock", async () => {
    await updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, plan: "x" });
    const [lock] = repository.lockForWrite.mock.invocationCallOrder;
    const [read] = repository.findEditableFields.mock.invocationCallOrder;
    const [update] = audit.auditedUpdate.mock.invocationCallOrder;
    expect(lock).toBeLessThan(read);
    expect(read).toBeLessThan(update);
  });

  describe("no effective change: no update, no version bump, no audit row", () => {
    const stored = storedFields({
      chiefComplaint: "Cojera",
      weightKg: 4.2,
      heartRateBpm: 120,
      physicalExam: { piel: { status: "abnormal", notes: "Prurito" }, ojos: { status: "normal" } },
      extraData: { mucosas: "rosadas", hidratacion: { porcentaje: "5-6", fuente: "clinica" } },
    });

    it.each([
      ["identical text and numbers", { chiefComplaint: "Cojera", weightKg: 4.2, heartRateBpm: 120 }],
      ["text that normalizes to the stored value", { chiefComplaint: "  Cojera  " }],
      ["null on a field already null", { diagnosis: null, plan: null }],
      ["the same attendedAt in another time zone", { attendedAt: "2026-01-10T09:30:00-06:00" }],
      [
        "equivalent JSON with another key order",
        {
          physicalExam: { ojos: { status: "normal" }, piel: { notes: "Prurito", status: "abnormal" } },
          extraData: { hidratacion: { fuente: "clinica", porcentaje: "5-6" }, mucosas: "rosadas" },
        },
      ],
    ])("%s", async (_label, values) => {
      repository.findEditableFields.mockResolvedValueOnce(stored);
      await expect(updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, ...values })).resolves.toBe(DETAIL);
      expect(audit.auditedUpdate).not.toHaveBeenCalled();
      expect(repository.findDetailInTx).toHaveBeenCalledWith(audit.tx, CONSULTATION);
    });

    it("still updates when a JSON value really differs (nested)", async () => {
      repository.findEditableFields.mockResolvedValueOnce(stored);
      await updateConsultationDraft(writer, {
        id: CONSULTATION,
        expectedVersion: 3,
        extraData: { mucosas: "rosadas", hidratacion: { porcentaje: "7-8", fuente: "clinica" } },
      });
      expect(audit.auditedUpdate).toHaveBeenCalledTimes(1);
      expect(Object.keys(audit.auditedUpdate.mock.calls[0][4])).toEqual(["extraData"]);
    });

    it.each([
      ["STALE_VERSION", lockedRow({ version: 4 })],
      ["CLOSED", lockedRow({ status: "CLOSED" })],
      ["DEACTIVATED", lockedRow({ deletedAt: new Date() })],
      ["NOT_FOUND", null],
    ])("state and version checks still win (%s)", async (code, row) => {
      repository.lockForWrite.mockResolvedValueOnce(row);
      repository.findEditableFields.mockResolvedValueOnce(stored);
      await expect(
        updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, chiefComplaint: "Cojera" }),
      ).rejects.toMatchObject({ code });
      expect(repository.findEditableFields).not.toHaveBeenCalled();
      expect(audit.auditedUpdate).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["NOT_FOUND", null],
    ["DEACTIVATED", lockedRow({ deletedAt: new Date() })],
    ["CLOSED", lockedRow({ status: "CLOSED", closedAt: new Date() })],
    ["STALE_VERSION", lockedRow({ version: 4 })],
    ["CLOSED", lockedRow({ status: "CLOSED", version: 9 })], // closed wins over stale
    ["DEACTIVATED", lockedRow({ status: "CLOSED", deletedAt: new Date(), version: 9 })], // deactivated wins
  ])("is %s for the locked state, without updating", async (code, row) => {
    repository.lockForWrite.mockResolvedValueOnce(row);
    await expect(updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, plan: "x" })).rejects.toMatchObject({ code });
    expect(audit.auditedUpdate).not.toHaveBeenCalled();
  });

  it("reports the current version on STALE_VERSION", async () => {
    repository.lockForWrite.mockResolvedValueOnce(lockedRow({ version: 7 }));
    await expect(updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, plan: "x" })).rejects.toMatchObject({
      expectedVersion: 3,
      currentVersion: 7,
    });
  });

  it("translates the audited helper's errors to domain errors", async () => {
    audit.auditedUpdate.mockRejectedValueOnce(new StaleVersionError("Consultation", CONSULTATION, 3, 4));
    await expect(updateConsultationDraft(writer, { id: CONSULTATION, expectedVersion: 3, plan: "x" })).rejects.toMatchObject({
      code: "STALE_VERSION",
      currentVersion: 4,
    });
  });
});

describe("closeConsultation", () => {
  const SERVER_NOW = new Date("2026-05-01T12:00:00.000Z");
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SERVER_NOW);
    return () => vi.useRealTimers();
  });

  const complete = { chiefComplaint: "Vómito", diagnosis: "Gastritis (provisional)", plan: "Dieta blanda" };

  it("closes a complete draft with the server's time and CLOSED status", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields(complete));
    await expect(closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3 })).resolves.toBe(DETAIL);
    expect(audit.auditedUpdate).toHaveBeenCalledWith(
      audit.tx,
      { actor: writer },
      "Consultation",
      CONSULTATION,
      { status: "CLOSED", closedAt: SERVER_NOW },
      { expectedVersion: 3 },
    );
  });

  it("saves the last changes and closes in one update, validating the merged state", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields({ chiefComplaint: "Vómito" }));
    await closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3, diagnosis: "Provisional", plan: "Control", weightKg: 4 });
    expect(audit.auditedUpdate).toHaveBeenCalledTimes(1);
    expect(audit.auditedUpdate.mock.calls[0][4]).toEqual({
      diagnosis: "Provisional",
      plan: "Control",
      weightKg: 4,
      status: "CLOSED",
      closedAt: SERVER_NOW,
    });
  });

  it("rejects an incomplete merged state with field errors, without updating", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields({ ...complete, plan: "   " }));
    await expect(closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3, diagnosis: null })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: {
        diagnosis: ["Escribe el diagnóstico para cerrar la consulta (puede ser provisional)."],
        plan: ["Escribe el plan para cerrar la consulta (puede ser provisional)."],
      },
    });
    expect(audit.auditedUpdate).not.toHaveBeenCalled();
  });

  it("never requires vital signs", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields(complete));
    await expect(closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3 })).resolves.toBe(DETAIL);
  });

  it("decides on the locked row: lock, then validate, then a single update", async () => {
    repository.findEditableFields.mockResolvedValueOnce(storedFields(complete));
    await closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3 });
    const [lock] = repository.lockForWrite.mock.invocationCallOrder;
    const [update] = audit.auditedUpdate.mock.invocationCallOrder;
    expect(lock).toBeLessThan(update);
    expect(audit.auditedUpdate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["CLOSED", lockedRow({ status: "CLOSED" })],
    ["DEACTIVATED", lockedRow({ deletedAt: new Date() })],
    ["STALE_VERSION", lockedRow({ version: 5 })],
    ["NOT_FOUND", null],
  ])("is %s without closing", async (code, row) => {
    repository.lockForWrite.mockResolvedValueOnce(row);
    await expect(closeConsultation(writer, { id: CONSULTATION, expectedVersion: 3 })).rejects.toMatchObject({ code });
    expect(audit.auditedUpdate).not.toHaveBeenCalled();
  });
});
