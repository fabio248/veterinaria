/**
 * Integration tests of the dynamic expediente in the clinical services:
 * configurable fields on consultations (validation, required-to-close, form
 * versions, retired fields), the consultation ↔ queue visit link, the visit
 * reason edited from the consultation, and «Datos del paciente».
 *
 * Run with `npm run test:clinical-db` / `npm run test:clinical-db:isolated`.
 * Every test runs in a transaction that always rolls back.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { FormScope, PatientSpecies, VisitReason } from "@/generated/prisma/enums";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { normalizeText } from "@/lib/text/normalize";
import { assertServerDatabase, assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";
import { FIELD_TYPE } from "./constants";
import type { FormDefinitionV1 } from "./definition/schema";
import { TEST_CONSULTATION_FORM } from "./test-fixtures";

const EXPECTED_DATABASE = assertTestDatabaseUrl(process.env.DATABASE_URL);

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => {
    throw new Error("outside a request");
  },
}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const routing = vi.hoisted(() => ({ router: null as unknown }));
vi.mock("@/lib/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/prisma")>();
  const { createTransactionRouter } = await import("@/test/prisma-test-transaction");
  const router = createTransactionRouter(actual.prisma);
  routing.router = router;
  return { prisma: router.client };
});

const { prisma } = await import("@/lib/prisma");
const forms = await import("./service/form.service");
const consultations = await import("@/modules/consultations/service/consultation.service");
const consultationErrors = await import("@/modules/consultations/errors");
const profile = await import("@/modules/patients/service/patient-profile.service");
const auditLabels = await import("./service/audit-labels");

type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
type Tx = TransactionOf<typeof prisma>;

afterAll(() => prisma.$disconnect());

const [server] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
if (server?.db !== EXPECTED_DATABASE) {
  await prisma.$disconnect();
  assertServerDatabase(server?.db, EXPECTED_DATABASE);
}

function sessionUser(id: string, permissions: PermissionKey[]): SessionUser {
  return { id, name: "Usuario de prueba", email: `${id}@test.invalid`, active: true, role: { key: "test", name: "Prueba" }, permissions };
}

async function fixtures(tx: Tx) {
  const tag = randomUUID();
  const role = await tx.role.create({ data: { key: `test-${tag}`, name: "Rol de prueba" } });
  const user = await tx.user.create({ data: { name: "Vet de prueba", email: `vet-${tag}@test.invalid`, roleId: role.id } });
  const owner = await tx.person.create({
    data: { firstNames: "Propietario", lastNames: "Prueba", nameNorm: normalizeText("Propietario Prueba"), createdById: user.id },
  });
  const patient = await tx.patient.create({
    data: {
      fileNumber: `T-${tag.slice(0, 8).toUpperCase()}`,
      name: "Paciente",
      nameNorm: normalizeText("Paciente"),
      species: PatientSpecies.REPTILE,
      ownerId: owner.id,
      createdById: user.id,
    },
  });
  // A far-future clinic day: never a real queue day; every test rolls back.
  const day = await tx.clinicDay.create({ data: { date: new Date("2099-01-15T00:00:00Z") } });
  const entry = await tx.queueEntry.create({
    data: {
      clinicDayId: day.id,
      patientId: patient.id,
      broughtById: owner.id,
      turnNumber: 1,
      sortKey: 1,
      isEmergency: true,
      reasons: [VisitReason.EMERGENCY, VisitReason.CONSULTATION],
      status: "IN_CONSULTATION",
      createdById: user.id,
    },
  });
  const visit = await tx.visit.create({ data: { patientId: patient.id, queueEntryId: entry.id, createdById: user.id } });
  const vet = sessionUser(user.id, ["consultations:read", "consultations:write", "patients:read", "patients:write"]);
  const admin = sessionUser(user.id, ["forms:manage"]);
  await publishTestForm(admin);
  return { vet, admin, patientId: patient.id, visitId: visit.id, entryId: entry.id };
}

/** Publishes the test «Consulta» form (src/modules/forms/test-fixtures.ts) inside the test's transaction. */
async function publishTestForm(admin: SessionUser) {
  const draft = await forms.startDraft(admin, FormScope.CONSULTATION);
  const saved = await forms.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition: TEST_CONSULTATION_FORM });
  return (await forms.publishDraft(admin, { versionId: draft.id, expectedVersion: saved.version })).published;
}


function inRollback(fn: (tx: Tx, f: Awaited<ReturnType<typeof fixtures>>) => Promise<void>) {
  return router.withRollback(async (tx) => fn(tx, await fixtures(tx)));
}

/** Publishes a new «Consulta» version: «Coloración de mucosas» becomes required, «Diagnóstico definitivo» retired. */
async function publishStricterForm(admin: SessionUser) {
  const draft = await forms.startDraft(admin, FormScope.CONSULTATION);
  const definition: FormDefinitionV1 = structuredClone(draft.definition);
  definition.sections[0].fields[0].required = true;
  definition.sections[0].fields[0].label = "Mucosas (color)";
  for (const section of definition.sections) section.fields = section.fields.filter((field) => field.key !== "diagnostico_definitivo");
  definition.sections[2].fields.push({ key: "pronostico", type: FIELD_TYPE.SHORT_TEXT, label: "Pronóstico", required: false });
  const saved = await forms.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition });
  return (await forms.publishDraft(admin, { versionId: draft.id, expectedVersion: saved.version })).published;
}

describe("consultations with configurable fields", () => {
  it("create stores values and the form version; logs each field", async () => {
    await inRollback(async (tx, f) => {
      const form = await forms.getPublishedForm(FormScope.CONSULTATION);
      const created = await consultations.createConsultationDraft(f.vet, {
        patientId: f.patientId,
        formVersionId: form.id,
        chiefComplaint: "Letargo",
        fieldValues: { coloracion_mucosas: "rosadas_palidas", examenes_consulta: ["heces", "citologia"], fecha_seguimiento: "2026-12-15" },
      });
      expect(created).toMatchObject({ formVersionId: form.id });
      expect(created.fieldValues).toEqual({
        coloracion_mucosas: "rosadas_palidas",
        examenes_consulta: ["heces", "citologia"],
        fecha_seguimiento: "2026-12-15",
      });

      const audit = await tx.auditLog.findFirstOrThrow({ where: { entityId: created.id, action: "CREATE" } });
      const changes = audit.changes as Record<string, { from: unknown; to: unknown }>;
      expect(changes["fieldValues.coloracion_mucosas"]).toEqual({ from: null, to: "rosadas_palidas" });
      expect(changes.chiefComplaint).toEqual({ from: null, to: "[redactado]" });
    });
  });

  it("rejects invalid values, unknown keys and an unknown patient; ignores a client-sent form version", async () => {
    await inRollback(async (_tx, f) => {
      const invalid = await consultations
        .createConsultationDraft(f.vet, { patientId: f.patientId, fieldValues: { examenes_consulta: ["heces", "no_se_realizo"], nope: 1 } })
        .catch((error: unknown) => error);
      expect(invalid).toBeInstanceOf(consultationErrors.ConsultationValidationError);
      const fieldErrors = (invalid as InstanceType<typeof consultationErrors.ConsultationValidationError>).fieldErrors;
      expect(Object.keys(fieldErrors).sort()).toEqual(["fieldValues", "fieldValues.examenes_consulta"]);

      // The server decides the version: a client-sent one (even another form's) is ignored.
      const patientForm = await forms.getPublishedForm(FormScope.PATIENT);
      const current = await forms.getPublishedForm(FormScope.CONSULTATION);
      const created = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, formVersionId: patientForm.id });
      expect(created.formVersionId).toBe(current.id);

      await expect(consultations.createConsultationDraft(f.vet, { patientId: randomUUID() })).rejects.toBeInstanceOf(
        consultationErrors.ConsultationPatientNotFoundError,
      );
    });
  });

  it("update patches one field, keeps the others, logs only what changed", async () => {
    await inRollback(async (tx, f) => {
      const draft = await consultations.createConsultationDraft(f.vet, {
        patientId: f.patientId,
        fieldValues: { coloracion_mucosas: "rosadas", deshidratacion: "5_6" },
      });
      const updated = await consultations.updateConsultationDraft(f.vet, {
        id: draft.id,
        expectedVersion: draft.version,
        fieldValues: { coloracion_mucosas: "ictericas", deshidratacion: null },
      });
      expect(updated.fieldValues).toEqual({ coloracion_mucosas: "ictericas" });
      const row = await tx.auditLog.findFirstOrThrow({ where: { entityId: draft.id, action: "UPDATE" } });
      expect(row.changes).toEqual({
        "fieldValues.coloracion_mucosas": { from: "rosadas", to: "ictericas" },
        "fieldValues.deshidratacion": { from: "5_6", to: null },
      });

      // Same values again: no write, no version bump.
      const again = await consultations.updateConsultationDraft(f.vet, { id: draft.id, expectedVersion: updated.version, fieldValues: { coloracion_mucosas: "ictericas" } });
      expect(again.version).toBe(updated.version);
    });
  });

  it("a draft is checked against the form it was started with; new drafts get the new form", async () => {
    await inRollback(async (_tx, f) => {
      const oldForm = await forms.getPublishedForm(FormScope.CONSULTATION);
      const draft = await consultations.createConsultationDraft(f.vet, {
        patientId: f.patientId,
        chiefComplaint: "Vómito",
        diagnosis: "Gastritis",
        plan: "Dieta",
        fieldValues: { diagnostico_definitivo: "Gastritis aguda" },
      });
      expect(draft.formVersionId).toBe(oldForm.id);
      // Mucosas becomes required, «Diagnóstico definitivo» is retired, «Pronóstico» is added.
      const newForm = await publishStricterForm(f.admin);

      // The started draft keeps its form, even when a (stale) client names the new one.
      const kept = await consultations.updateConsultationDraft(f.vet, {
        id: draft.id,
        expectedVersion: draft.version,
        formVersionId: newForm.id,
        fieldValues: { diagnostico_definitivo: "Gastritis crónica" },
      });
      expect(kept.formVersionId).toBe(oldForm.id);
      expect(kept.fieldValues).toEqual({ diagnostico_definitivo: "Gastritis crónica" });
      // A question its form doesn't have can't be written.
      await expect(
        consultations.updateConsultationDraft(f.vet, { id: draft.id, expectedVersion: kept.version, fieldValues: { pronostico: "Bueno" } }),
      ).rejects.toBeInstanceOf(consultationErrors.ConsultationValidationError);
      // Closes with its own form's rules: the new required question doesn't apply.
      const closed = await consultations.closeConsultation(f.vet, { id: draft.id, expectedVersion: kept.version, formVersionId: newForm.id });
      expect(closed).toMatchObject({ status: "CLOSED", formVersionId: oldForm.id });

      // A draft started now gets the new form and its rules.
      const fresh = await consultations.createConsultationDraft(f.vet, {
        patientId: f.patientId,
        chiefComplaint: "Tos",
        diagnosis: "Traqueítis",
        plan: "Reposo",
        fieldValues: { pronostico: "Bueno" },
      });
      expect(fresh.formVersionId).toBe(newForm.id);
      const blocked = await consultations.closeConsultation(f.vet, { id: fresh.id, expectedVersion: fresh.version }).catch((error: unknown) => error);
      expect(blocked).toBeInstanceOf(consultationErrors.ConsultationValidationError);
      expect((blocked as InstanceType<typeof consultationErrors.ConsultationValidationError>).fieldErrors).toEqual({
        "fieldValues.coloracion_mucosas": ["Responde «Mucosas (color)» para cerrar la consulta."],
      });
      const freshClosed = await consultations.closeConsultation(f.vet, {
        id: fresh.id,
        expectedVersion: fresh.version,
        fieldValues: { coloracion_mucosas: "rosadas" },
      });
      expect(freshClosed.status).toBe("CLOSED");

      // The old version still renders its own labels.
      const old = await forms.getFormVersion(oldForm.id);
      expect(old?.definition.sections[0].fields[0].label).toBe("Coloración de mucosas");
    });
  });

  it("legacy drafts without values keep their version until the configurable fields are touched", async () => {
    await inRollback(async (_tx, f) => {
      const draft = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, chiefComplaint: "Tos" });
      const updated = await consultations.updateConsultationDraft(f.vet, { id: draft.id, expectedVersion: draft.version, subjective: "Desde ayer" });
      expect(updated.formVersionId).toBe(draft.formVersionId);
      expect(updated.fieldValues).toBeNull();
    });
  });
});

describe("«Datos del paciente»", () => {
  it("autosave merges patches under a lock and logs each field with real values", async () => {
    await inRollback(async (tx, f) => {
      const form = await forms.getPublishedForm(FormScope.PATIENT);
      await profile.updatePatientProfile(f.vet, { patientId: f.patientId, formVersionId: form.id, fieldValues: { alergias: "Penicilina" } });
      const saved = await profile.updatePatientProfile(f.vet, {
        patientId: f.patientId,
        formVersionId: form.id,
        fieldValues: { comportamiento: ["nervioso", "no_alimentar"], requiere_bozal: true },
      });
      expect(saved.fieldValues).toEqual({ alergias: "Penicilina", comportamiento: ["nervioso", "no_alimentar"], requiere_bozal: true });

      const rows = await tx.auditLog.findMany({ where: { entityType: "Patient", entityId: f.patientId }, orderBy: { createdAt: "asc" } });
      expect(rows.map((row) => row.changes)).toEqual([
        { "fieldValues.alergias": { from: null, to: "Penicilina" }, formVersionId: { from: null, to: form.id } },
        { "fieldValues.comportamiento": { from: null, to: ["nervioso", "no_alimentar"] }, "fieldValues.requiere_bozal": { from: null, to: true } },
      ]);
    });
  });

  it("rejects bad values and missing permission", async () => {
    await inRollback(async (_tx, f) => {
      const form = await forms.getPublishedForm(FormScope.PATIENT);
      const error = await profile
        .updatePatientProfile(f.vet, { patientId: f.patientId, formVersionId: form.id, fieldValues: { estado_reproductivo: "otro" } })
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({ code: "INVALID_INPUT", fieldErrors: { "fieldValues.estado_reproductivo": [expect.any(String)] } });
      const reader = sessionUser(f.vet.id, ["patients:read"]);
      await expect(
        profile.updatePatientProfile(reader, { patientId: f.patientId, formVersionId: form.id, fieldValues: {} }),
      ).rejects.toThrow(/Missing permission/);
    });
  });
});

describe("bitácora labels: the form version a value was captured with", () => {
  async function publishWith(admin: SessionUser, edit: (definition: FormDefinitionV1) => void) {
    const draft = await forms.startDraft(admin, FormScope.CONSULTATION);
    const definition: FormDefinitionV1 = structuredClone(draft.definition);
    edit(definition);
    const saved = await forms.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition });
    return (await forms.publishDraft(admin, { versionId: draft.id, expectedVersion: saved.version })).published;
  }

  it("a renamed field keeps its old label on rows captured before the rename", async () => {
    await inRollback(async (tx, f) => {
      const withPulse = await publishWith(f.admin, (definition) => {
        definition.sections[0].fields.push({ key: "pulso", type: FIELD_TYPE.NUMBER, label: "Pulso", required: false, unit: "lpm" });
      });
      const draft = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, fieldValues: { pulso: 80 } });
      expect(draft.formVersionId).toBe(withPulse.id);
      const renamed = await publishWith(f.admin, (definition) => {
        definition.sections[0].fields.find((field) => field.key === "pulso")!.label = "Pulso femoral";
      });
      // Started before the rename: it keeps its form, so every row reads «Pulso».
      await consultations.updateConsultationDraft(f.vet, { id: draft.id, expectedVersion: draft.version, fieldValues: { pulso: 90 } });
      // Started after it: «Pulso femoral».
      const later = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, fieldValues: { pulso: 96 } });
      expect(later.formVersionId).toBe(renamed.id);

      const rows = await tx.auditLog.findMany({
        where: { entityType: "Consultation", entityId: { in: [draft.id, later.id] } },
        orderBy: { createdAt: "asc" },
        select: { id: true, entityType: true, entityId: true, changes: true },
      });
      expect(rows).toHaveLength(3);
      const captured = await auditLabels.loadCapturedFields(rows);
      const label = (rowId: string, side: "before" | "after") => captured.get(rowId)?.[side]?.get("pulso")?.label;
      const [created, updated] = rows.filter((row) => row.entityId === draft.id);
      const laterCreated = rows.find((row) => row.entityId === later.id)!;
      expect(label(created.id, "after")).toBe("Pulso");
      expect(label(updated.id, "before")).toBe("Pulso");
      expect(label(updated.id, "after")).toBe("Pulso");
      expect(label(laterCreated.id, "after")).toBe("Pulso femoral");
    });
  });

  it("ignores rows without configurable fields", async () => {
    await inRollback(async (_tx, f) => {
      const captured = await auditLabels.loadCapturedFields([{ id: "x", entityType: "QueueEntry", entityId: f.entryId, changes: { reasons: {} } }]);
      expect(captured.size).toBe(0);
    });
  });
});
