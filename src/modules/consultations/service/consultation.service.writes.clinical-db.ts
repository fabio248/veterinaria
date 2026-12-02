/**
 * Clinical integration tests of the write services (create / update / close)
 * against veterinaria_test.
 *
 * Run ONLY with `npm run test:clinical-db` (guarded to
 * 127.0.0.1:5433/veterinaria_test; re-checked below before Prisma loads).
 *
 * Isolation (see src/test/prisma-test-transaction.ts): `@/lib/prisma` is
 * routed through one transaction per test that always rolls back; the
 * services' runAudited() becomes a SAVEPOINT inside it, and any write
 * attempted outside a test transaction is refused. All data is synthetic.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ConsultationStatus, PatientSpecies } from "@/generated/prisma/enums";
import { REDACTED } from "@/lib/audit/diff";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { assertConnectedToClinicalTestDatabase, seedClinicalBase, sessionUser } from "@/test/clinical-fixtures";
import { assertTestDatabaseUrl } from "@/test/test-db-guard";
import { CONCURRENT_ROLLBACK_MESSAGE, OUTSIDE_ROLLBACK_MESSAGE, type TransactionOf } from "@/test/prisma-test-transaction";

// No connection: checks the target for the active profile (legacy or verified isolated) before Prisma is loaded.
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
const { ForbiddenError } = await import("@/lib/auth/authorize");
const { consultationRepository } = await import("../repository/consultation.repository");
const { closeConsultation, createClosedConsultation, createConsultationDraft, updateConsultationDraft } = await import("./consultation.service");
const { runAudited } = await import("@/lib/audit/audited");

type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
type Tx = TransactionOf<typeof prisma>;

afterAll(() => prisma.$disconnect());

await assertConnectedToClinicalTestDatabase(prisma, EXPECTED_DATABASE);

/** Marks this run's rows so the final checks can prove nothing persisted. */
const RUN_TAG = `itest-w-${randomUUID()}`;
/** Planted in clinical fields; must never appear in the audit log. */
const SECRET = "SECRETO_CLINICO_9c1e";

type Fixtures = {
  writer: SessionUser;
  editor: SessionUser;
  activePatient: string;
  deactivatedPatient: string;
};

async function seed(tx: Tx): Promise<Fixtures> {
  const { users, patient } = await seedClinicalBase(tx, { vet: `${RUN_TAG} vet`, editor: `${RUN_TAG} editor` });
  const [active, deactivated] = [
    await patient("Paciente", { species: PatientSpecies.CAT }),
    await patient("Paciente", { species: PatientSpecies.CAT, deletedAt: new Date() }),
  ];
  const permissions: PermissionKey[] = ["consultations:read", "consultations:write"];
  return {
    writer: sessionUser(users.vet.id, users.vet.name, permissions),
    editor: sessionUser(users.editor.id, users.editor.name, permissions),
    activePatient: active.id,
    deactivatedPatient: deactivated.id,
  };
}

/** Runs `fn` with fresh fixtures inside a transaction that always rolls back. */
function inRollback(fn: (tx: Tx, f: Fixtures) => Promise<void>) {
  return router.withRollback(async (tx) => fn(tx, await seed(tx)));
}

function auditRows(tx: Tx, entityId: string) {
  return tx.auditLog.findMany({ where: { entityType: "Consultation", entityId }, orderBy: { createdAt: "asc" } });
}

/** Columns the DTO doesn't expose, read straight from the table. */
async function rawRow(tx: Tx, id: string) {
  const [row] = await tx.$queryRaw<
    { createdById: string; updatedById: string; veterinarianId: string; extraData_is_null: boolean; physicalExam_is_null: boolean }[]
  >`SELECT "createdById", "updatedById", "veterinarianId",
           "extraData" IS NULL AS "extraData_is_null", "physicalExam" IS NULL AS "physicalExam_is_null"
    FROM consultations WHERE id = ${id}`;
  return row;
}

const complete = { chiefComplaint: `${RUN_TAG} Vómito ${SECRET}`, diagnosis: `Gastritis (provisional) ${SECRET}`, plan: `Dieta ${SECRET}` };

describe("isolation canary", () => {
  it("a service write inside withRollback is visible inside and gone afterwards", async () => {
    let id = "";
    await inRollback(async (tx, f) => {
      id = (await createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: RUN_TAG })).id;
      expect(await tx.consultation.count({ where: { id } })).toBe(1);
    });
    expect(id).not.toBe("");
    expect(await prisma.consultation.count({ where: { id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { entityType: "Consultation", entityId: id } })).toBe(0);
  });

  it("a service write outside withRollback is refused, not committed", async () => {
    const actor = sessionUser(randomUUID(), "Nadie", ["consultations:read", "consultations:write"]);
    await expect(createConsultationDraft(actor, { patientId: randomUUID() })).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
  });
});

describe("createClosedConsultation (veterinaria_test)", () => {
  it("creates the consultation already CLOSED, with closedAt and a single CREATE audit row", async () => {
    await inRollback(async (tx, f) => {
      const before = Date.now();
      const c = await createClosedConsultation(f.writer, { patientId: f.activePatient, ...complete });
      expect(c).toMatchObject({ status: ConsultationStatus.CLOSED, version: 1, veterinarian: { id: f.writer.id } });
      expect(c.closedAt!.getTime()).toBeGreaterThanOrEqual(before);
      const rows = await auditRows(tx, c.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "CREATE" });
      expect((rows[0].changes as Record<string, { to: unknown }>).status).toEqual({ from: null, to: ConsultationStatus.CLOSED });
    });
  });

  it("applies the closing rule before writing anything", async () => {
    await inRollback(async (tx, f) => {
      await expect(
        createClosedConsultation(f.writer, { patientId: f.activePatient, chiefComplaint: `${RUN_TAG} Vacuna` }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(await tx.auditLog.count({ where: { entityType: "Consultation", actorId: f.writer.id } })).toBe(0);
    });
  });

  it("the created consultation is read-only", async () => {
    await inRollback(async (_tx, f) => {
      const c = await createClosedConsultation(f.writer, { patientId: f.activePatient, ...complete });
      await expect(updateConsultationDraft(f.writer, { id: c.id, expectedVersion: c.version, plan: "Otro" })).rejects.toMatchObject({
        code: "CLOSED",
      });
    });
  });
});

describe("createConsultationDraft (veterinaria_test)", () => {
  it("creates an empty DRAFT: veterinarian and authorship from the actor, version 1", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      expect(c).toMatchObject({
        patientId: f.activePatient,
        status: ConsultationStatus.DRAFT,
        version: 1,
        clinicalDataVersion: 1,
        closedAt: null,
        chiefComplaint: null,
        diagnosis: null,
        plan: null,
        veterinarian: { id: f.writer.id, name: f.writer.name },
      });
      expect(await rawRow(tx, c.id)).toMatchObject({
        veterinarianId: f.writer.id,
        createdById: f.writer.id,
        updatedById: f.writer.id,
      });
    });
  });

  it("creates a partial draft; cleared JSON sections are SQL NULL", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, {
        patientId: f.activePatient,
        attendedAt: "2026-01-10T09:30:00-06:00",
        chiefComplaint: `${RUN_TAG} Tos`,
        weightKg: 3.1,
        heartRateBpm: 180,
        physicalExam: { respiratorio: { status: "abnormal", notes: "Sibilancias" } },
        extraData: null,
      });
      expect(c).toMatchObject({
        attendedAt: new Date("2026-01-10T15:30:00.000Z"),
        weightKg: 3.1,
        heartRateBpm: 180,
        physicalExam: { respiratorio: { status: "abnormal", notes: "Sibilancias" } },
        extraData: null,
        subjective: null,
      });
      expect(await rawRow(tx, c.id)).toMatchObject({ extraData_is_null: true, physicalExam_is_null: false });
    });
  });

  it("audits the creation without clinical values or patient / veterinarian ids", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete, temperatureC: 39.4 });
      const rows = await auditRows(tx, c.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "CREATE", actorId: f.writer.id, entityId: c.id });
      const changes = rows[0].changes as Record<string, { from: unknown; to: unknown }>;
      expect(changes.status).toEqual({ from: null, to: ConsultationStatus.DRAFT });
      expect(changes.chiefComplaint).toEqual({ from: null, to: REDACTED });
      expect(changes.patientId).toEqual({ from: null, to: REDACTED });
      const serialized = JSON.stringify(changes);
      for (const leaked of [SECRET, "39.4", f.activePatient, f.writer.id]) expect(serialized).not.toContain(leaked);
    });
  });

  it("rejects a missing or deactivated patient without writing", async () => {
    await inRollback(async (tx, f) => {
      await expect(createConsultationDraft(f.writer, { patientId: randomUUID() })).rejects.toMatchObject({ code: "PATIENT_NOT_FOUND" });
      await expect(createConsultationDraft(f.writer, { patientId: f.deactivatedPatient })).rejects.toMatchObject({
        code: "PATIENT_INACTIVE",
      });
      expect(await tx.consultation.count({ where: { patientId: f.deactivatedPatient } })).toBe(0);
      expect(await tx.auditLog.count({ where: { entityType: "Consultation", actorId: f.writer.id } })).toBe(0);
    });
  });

  it("rejects an actor without consultations:write, and input that tries to set the veterinarian", async () => {
    await inRollback(async (tx, f) => {
      const reader = sessionUser(f.writer.id, f.writer.name, ["patients:read"]);
      await expect(createConsultationDraft(reader, { patientId: f.activePatient })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        createConsultationDraft(f.writer, { patientId: f.activePatient, veterinarianId: f.editor.id }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(await tx.consultation.count({ where: { patientId: f.activePatient } })).toBe(0);
    });
  });
});

describe("updateConsultationDraft (veterinaria_test)", () => {
  it("updates SOAP and vitals, keeps absent fields, clears null ones, bumps version once", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, {
        patientId: f.activePatient,
        chiefComplaint: `${RUN_TAG} Cojera`,
        subjective: "Desde ayer",
        weightKg: 5,
        physicalExam: { musculoesqueletico: { status: "abnormal" } },
      });

      const updated = await updateConsultationDraft(f.editor, {
        id: c.id,
        expectedVersion: 1,
        objective: "Dolor en miembro posterior",
        temperatureC: 38.9,
        subjective: null,
        physicalExam: null,
      });

      expect(updated).toMatchObject({
        version: 2,
        chiefComplaint: `${RUN_TAG} Cojera`, // absent: kept
        weightKg: 5, // absent: kept
        objective: "Dolor en miembro posterior",
        temperatureC: 38.9,
        subjective: null, // cleared
        physicalExam: null, // cleared
        veterinarian: { id: f.writer.id }, // unchanged by another editor
      });
      expect(await rawRow(tx, c.id)).toMatchObject({
        veterinarianId: f.writer.id,
        createdById: f.writer.id,
        updatedById: f.editor.id,
        physicalExam_is_null: true,
      });
    });
  });

  it("audits only the changed fields, redacted", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, diagnosis: `Otitis ${SECRET}` });
      await updateConsultationDraft(f.editor, { id: c.id, expectedVersion: 1, diagnosis: `Otitis externa ${SECRET}`, heartRateBpm: 120 });
      const rows = await auditRows(tx, c.id);
      expect(rows.map((r) => r.action)).toEqual(["CREATE", "UPDATE"]);
      expect(rows[1].actorId).toBe(f.editor.id);
      expect(rows[1].changes).toEqual({
        diagnosis: { from: REDACTED, to: REDACTED },
        heartRateBpm: { from: null, to: REDACTED },
      });
      expect(JSON.stringify(rows.map((r) => r.changes))).not.toContain(SECRET);
    });
  });

  it("rejects a stale version without writing or auditing", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      await updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 1, plan: "A" });
      await expect(updateConsultationDraft(f.editor, { id: c.id, expectedVersion: 1, plan: "B" })).rejects.toMatchObject({
        code: "STALE_VERSION",
        expectedVersion: 1,
        currentVersion: 2,
      });
      expect(await tx.consultation.findUniqueOrThrow({ where: { id: c.id }, select: { plan: true, version: true } })).toEqual({
        plan: "A",
        version: 2,
      });
      expect(await auditRows(tx, c.id)).toHaveLength(2);
    });
  });

  it("rejects missing, deactivated and closed consultations", async () => {
    await inRollback(async (tx, f) => {
      await expect(updateConsultationDraft(f.writer, { id: randomUUID(), expectedVersion: 1, plan: "x" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      const deactivated = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      await tx.consultation.update({ where: { id: deactivated.id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
      await expect(updateConsultationDraft(f.writer, { id: deactivated.id, expectedVersion: 2, plan: "x" })).rejects.toMatchObject({
        code: "DEACTIVATED",
      });

      const closed = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      await closeConsultation(f.writer, { id: closed.id, expectedVersion: 1 });
      await expect(updateConsultationDraft(f.writer, { id: closed.id, expectedVersion: 2, plan: "x" })).rejects.toMatchObject({
        code: "CLOSED",
      });
      await expect(updateConsultationDraft(f.writer, { id: closed.id, expectedVersion: 1, plan: "x" })).rejects.toMatchObject({
        code: "CLOSED", // closed wins over a stale version
      });
    });
  });

  it("rejects an empty update without bumping the version", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      await expect(updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 1 })).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect((await tx.consultation.findUniqueOrThrow({ where: { id: c.id } })).version).toBe(1);
    });
  });

  it("rejects an actor without consultations:write", async () => {
    await inRollback(async (_tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      const reader = sessionUser(f.editor.id, f.editor.name, ["patients:read"]);
      await expect(updateConsultationDraft(reader, { id: c.id, expectedVersion: 1, plan: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});

describe("closeConsultation (veterinaria_test)", () => {
  it("closes with the three required fields, server time and a single version bump", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      const before = Date.now();
      const closed = await closeConsultation(f.editor, { id: c.id, expectedVersion: 1 });
      const after = Date.now();

      expect(closed).toMatchObject({ status: ConsultationStatus.CLOSED, version: 2, weightKg: null });
      expect(closed.closedAt!.getTime()).toBeGreaterThanOrEqual(before - 1);
      expect(closed.closedAt!.getTime()).toBeLessThanOrEqual(after + 1);

      const rows = await auditRows(tx, c.id);
      expect(rows.map((r) => r.action)).toEqual(["CREATE", "UPDATE"]);
      expect(rows[1].changes).toEqual({
        status: { from: ConsultationStatus.DRAFT, to: ConsultationStatus.CLOSED },
        closedAt: { from: null, to: closed.closedAt!.toISOString() },
      });
    });
  });

  it("saves the last changes and closes in one operation", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: complete.chiefComplaint });
      const closed = await closeConsultation(f.writer, {
        id: c.id,
        expectedVersion: 1,
        diagnosis: complete.diagnosis,
        plan: complete.plan,
        heartRateBpm: 140,
      });
      expect(closed).toMatchObject({ status: ConsultationStatus.CLOSED, version: 2, diagnosis: complete.diagnosis, heartRateBpm: 140 });
      const rows = await auditRows(tx, c.id);
      expect(rows).toHaveLength(2);
      expect(Object.keys(rows[1].changes as object).sort()).toEqual(["closedAt", "diagnosis", "heartRateBpm", "plan", "status"]);
      expect(JSON.stringify(rows[1].changes)).not.toContain(SECRET);
    });
  });

  it("rejects an incomplete closing, leaving the draft untouched and unaudited", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: complete.chiefComplaint });
      await expect(closeConsultation(f.writer, { id: c.id, expectedVersion: 1, plan: complete.plan })).rejects.toMatchObject({
        code: "INVALID_INPUT",
        fieldErrors: { diagnosis: ["Escribe el diagnóstico para cerrar la consulta (puede ser provisional)."] },
      });
      await expect(closeConsultation(f.writer, { id: c.id, expectedVersion: 1, ...complete, chiefComplaint: null })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      });
      expect(await tx.consultation.findUniqueOrThrow({ where: { id: c.id }, select: { status: true, version: true, plan: true } })).toEqual({
        status: ConsultationStatus.DRAFT,
        version: 1,
        plan: null,
      });
      expect(await auditRows(tx, c.id)).toHaveLength(1);
    });
  });

  it("never takes closedAt from input", async () => {
    await inRollback(async (_tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      await expect(
        closeConsultation(f.writer, { id: c.id, expectedVersion: 1, closedAt: "2000-01-01T00:00:00Z" }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });
  });

  it("keeps a closed consultation read-only: no update, no second close", async () => {
    await inRollback(async (_tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      await closeConsultation(f.writer, { id: c.id, expectedVersion: 1 });
      await expect(closeConsultation(f.writer, { id: c.id, expectedVersion: 2 })).rejects.toMatchObject({ code: "CLOSED" });
      await expect(updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 2, plan: "Otro" })).rejects.toMatchObject({
        code: "CLOSED",
      });
    });
  });

  it("increments the version exactly once per successful write", async () => {
    await inRollback(async (_tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      const v2 = await updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 1, ...complete });
      const v3 = await updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 2, weightKg: 4 });
      const v4 = await closeConsultation(f.writer, { id: c.id, expectedVersion: 3 });
      expect([c.version, v2.version, v3.version, v4.version]).toEqual([1, 2, 3, 4]);
    });
  });
});

describe("traceability: collaborative editing between veterinarians (veterinaria_test)", () => {
  it("A creates, B edits, B saves without changes, B closes: responsible stays A, every step is attributed", async () => {
    await inRollback(async (tx, f) => {
      const vetA = f.writer;
      const vetB = f.editor;

      // A creates the draft.
      const c = await createConsultationDraft(vetA, { patientId: f.activePatient, chiefComplaint: complete.chiefComplaint });
      expect(await rawRow(tx, c.id)).toMatchObject({ veterinarianId: vetA.id, createdById: vetA.id, updatedById: vetA.id });

      // B edits A's draft (allowed: any holder of consultations:write).
      const edited = await updateConsultationDraft(vetB, {
        id: c.id,
        expectedVersion: 1,
        subjective: `Anamnesis ${SECRET}`,
        temperatureC: 39.7,
      });
      expect(edited).toMatchObject({ version: 2, veterinarian: { id: vetA.id } });
      expect(await rawRow(tx, c.id)).toMatchObject({ veterinarianId: vetA.id, createdById: vetA.id, updatedById: vetB.id });

      // B saves the same values again: no write, no audit row, nothing attributed.
      const unchanged = await updateConsultationDraft(vetB, { id: c.id, expectedVersion: 2, temperatureC: 39.7 });
      expect(unchanged.version).toBe(2);

      // B closes it, saving the last changes in the same operation.
      const closed = await closeConsultation(vetB, {
        id: c.id,
        expectedVersion: 2,
        diagnosis: complete.diagnosis,
        plan: complete.plan,
      });
      expect(closed).toMatchObject({ status: ConsultationStatus.CLOSED, version: 3, veterinarian: { id: vetA.id } });
      expect(await rawRow(tx, c.id)).toMatchObject({ veterinarianId: vetA.id, createdById: vetA.id, updatedById: vetB.id });

      // Audit trail: CREATE by A, UPDATE by B, close (UPDATE DRAFT -> CLOSED) by B. Nothing for the no-op save.
      const rows = await auditRows(tx, c.id);
      expect(rows.map((r) => [r.action, r.actorId])).toEqual([
        ["CREATE", vetA.id],
        ["UPDATE", vetB.id],
        ["UPDATE", vetB.id],
      ]);
      expect(rows[1].changes).toEqual({
        subjective: { from: null, to: REDACTED },
        temperatureC: { from: null, to: REDACTED },
      });
      expect(rows[2].changes).toEqual({
        status: { from: ConsultationStatus.DRAFT, to: ConsultationStatus.CLOSED },
        closedAt: { from: null, to: closed.closedAt!.toISOString() },
        diagnosis: { from: null, to: REDACTED },
        plan: { from: null, to: REDACTED },
      });
      for (const row of rows) expect(row.createdAt).toBeInstanceOf(Date);

      // No clinical values, no patient / veterinarian ids, no identity bookkeeping in the bitácora.
      const serialized = JSON.stringify(rows.map((r) => r.changes));
      for (const leaked of [SECRET, "39.7", f.activePatient, vetA.id, vetB.id]) expect(serialized).not.toContain(leaked);
      const changesOf = (i: number) => rows[i].changes as Record<string, { from: unknown; to: unknown }>;
      // CREATE lists who / which patient only as redacted values (PR 1 design); updates never touch them.
      expect(changesOf(0).veterinarianId).toEqual({ from: null, to: REDACTED });
      expect(changesOf(0).patientId).toEqual({ from: null, to: REDACTED });
      for (const i of [1, 2]) {
        expect(changesOf(i)).not.toHaveProperty("veterinarianId");
        expect(changesOf(i)).not.toHaveProperty("patientId");
      }
      // Bookkeeping is never copied: the actor is the row's actorId.
      for (const field of ["createdById", "updatedById", "createdAt"]) {
        expect(rows.every((r) => !(field in (r.changes as object)))).toBe(true);
      }
    });
  });

  it.each(["veterinarianId", "createdById", "updatedById", "patientId"])(
    "rejects %s sent by the client on update and close, leaving the row and the bitácora untouched",
    async (field) => {
      await inRollback(async (tx, f) => {
        const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
        const spoof = { [field]: f.editor.id };
        await expect(
          updateConsultationDraft(f.editor, { id: c.id, expectedVersion: 1, plan: "Otro", ...spoof }),
        ).rejects.toMatchObject({ code: "INVALID_INPUT" });
        await expect(closeConsultation(f.editor, { id: c.id, expectedVersion: 1, ...spoof })).rejects.toMatchObject({
          code: "INVALID_INPUT",
        });
        expect(await rawRow(tx, c.id)).toMatchObject({
          veterinarianId: f.writer.id,
          createdById: f.writer.id,
          updatedById: f.writer.id,
        });
        expect((await tx.consultation.findUniqueOrThrow({ where: { id: c.id } })).version).toBe(1);
        expect(await auditRows(tx, c.id)).toHaveLength(1);
      });
    },
  );
});

describe("bitácora is append-only for the application (veterinaria_test)", () => {
  it("rejects updating an audit row through Prisma", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      const [row] = await auditRows(tx, c.id);
      // The failing statement aborts only this savepoint; the test transaction stays usable.
      await expect(
        runAudited((inner) => inner.auditLog.update({ where: { id: row.id }, data: { actorId: f.editor.id } })),
      ).rejects.toThrow(/append-only/);
      expect((await auditRows(tx, c.id))[0].actorId).toBe(f.writer.id);
    });
  });

  it("rejects deleting audit rows (Prisma client guard and database trigger)", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient });
      const [row] = await auditRows(tx, c.id);
      await expect(runAudited((inner) => inner.auditLog.deleteMany({ where: { id: row.id } }))).rejects.toThrow(/never hard-deleted/);
      await expect(runAudited((inner) => inner.$executeRaw`DELETE FROM "audit_logs" WHERE "id" = ${row.id}`)).rejects.toThrow(
        /append-only/,
      );
      expect(await auditRows(tx, c.id)).toHaveLength(1);
    });
  });
});

describe("atomicity: a failure reverts the write and its audit row", () => {
  it("create", async () => {
    await inRollback(async (tx, f) => {
      const spy = vi.spyOn(consultationRepository, "findDetailInTx").mockRejectedValueOnce(new Error("fallo inyectado"));
      try {
        await expect(createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: RUN_TAG })).rejects.toThrow(
          "fallo inyectado",
        );
      } finally {
        spy.mockRestore();
      }
      // The service's own transaction (a savepoint here) rolled back; the test transaction is still usable.
      expect(await tx.consultation.count({ where: { patientId: f.activePatient } })).toBe(0);
      expect(await tx.auditLog.count({ where: { entityType: "Consultation", actorId: f.writer.id } })).toBe(0);
    });
  });

  it("update and close", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      const spy = vi.spyOn(consultationRepository, "findDetailInTx").mockRejectedValue(new Error("fallo inyectado"));
      try {
        await expect(updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 1, weightKg: 9 })).rejects.toThrow("fallo inyectado");
        await expect(closeConsultation(f.writer, { id: c.id, expectedVersion: 1 })).rejects.toThrow("fallo inyectado");
      } finally {
        spy.mockRestore();
      }
      expect(await tx.consultation.findUniqueOrThrow({ where: { id: c.id }, select: { status: true, version: true, weightKg: true } })).toEqual({
        status: ConsultationStatus.DRAFT,
        version: 1,
        weightKg: null,
      });
      expect((await auditRows(tx, c.id)).map((r) => r.action)).toEqual(["CREATE"]);
    });
  });
});

describe("updates without effective changes (veterinaria_test)", () => {
  /** version, updatedAt, updatedById and audit row count of a consultation. */
  async function writeMarks(tx: Tx, id: string) {
    const row = await tx.consultation.findUniqueOrThrow({ where: { id }, select: { version: true, updatedAt: true, updatedById: true } });
    return { ...row, auditRows: (await auditRows(tx, id)).length };
  }

  const exam = { piel: { status: "abnormal", notes: "Prurito" }, ojos: { status: "normal" } };
  const extra = { mucosas: "rosadas", hidratacion: { porcentaje: "5-6", fuente: "clinica" } };

  async function draftWithData(f: Fixtures) {
    return createConsultationDraft(f.writer, {
      patientId: f.activePatient,
      attendedAt: "2026-01-10T15:30:00Z",
      chiefComplaint: `${RUN_TAG} Cojera`,
      weightKg: 4.2,
      heartRateBpm: 120,
      physicalExam: exam,
      extraData: extra,
    });
  }

  it("identical values: no UPDATE, no version bump, no audit row; returns the current detail", async () => {
    await inRollback(async (tx, f) => {
      const c = await draftWithData(f);
      const before = await writeMarks(tx, c.id);
      const result = await updateConsultationDraft(f.editor, {
        id: c.id,
        expectedVersion: 1,
        chiefComplaint: `  ${RUN_TAG} Cojera  `, // normalizes to the stored text
        weightKg: 4.2,
        heartRateBpm: 120,
        attendedAt: "2026-01-10T09:30:00-06:00", // same instant
        diagnosis: null, // already null
      });
      expect(result).toEqual(c);
      expect(await writeMarks(tx, c.id)).toEqual(before); // same version, updatedAt, updatedById, audit rows
    });
  });

  it("equivalent JSON with another key order is not a change", async () => {
    await inRollback(async (tx, f) => {
      const c = await draftWithData(f);
      const before = await writeMarks(tx, c.id);
      await updateConsultationDraft(f.editor, {
        id: c.id,
        expectedVersion: 1,
        physicalExam: { ojos: { status: "normal" }, piel: { notes: "Prurito", status: "abnormal" } },
        extraData: { hidratacion: { fuente: "clinica", porcentaje: "5-6" }, mucosas: "rosadas" },
      });
      expect(await writeMarks(tx, c.id)).toEqual(before);
    });
  });

  it("a stale expectedVersion wins even when the values are identical", async () => {
    await inRollback(async (tx, f) => {
      const c = await draftWithData(f);
      await updateConsultationDraft(f.writer, { id: c.id, expectedVersion: 1, plan: "Control" });
      const before = await writeMarks(tx, c.id);
      await expect(updateConsultationDraft(f.editor, { id: c.id, expectedVersion: 1, plan: "Control" })).rejects.toMatchObject({
        code: "STALE_VERSION",
        currentVersion: 2,
      });
      expect(await writeMarks(tx, c.id)).toEqual(before);
    });
  });

  it("CLOSED and DEACTIVATED win even when the values are identical", async () => {
    await inRollback(async (tx, f) => {
      const closed = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      await closeConsultation(f.writer, { id: closed.id, expectedVersion: 1 });
      await expect(
        updateConsultationDraft(f.writer, { id: closed.id, expectedVersion: 2, plan: complete.plan }),
      ).rejects.toMatchObject({ code: "CLOSED" });

      const deactivated = await draftWithData(f);
      await tx.consultation.update({ where: { id: deactivated.id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
      await expect(
        updateConsultationDraft(f.writer, { id: deactivated.id, expectedVersion: 2, weightKg: 4.2 }),
      ).rejects.toMatchObject({ code: "DEACTIVATED" });
    });
  });

  it("a real change among identical values: version +1 and an audit row with only that field", async () => {
    await inRollback(async (tx, f) => {
      const c = await draftWithData(f);
      const updated = await updateConsultationDraft(f.editor, {
        id: c.id,
        expectedVersion: 1,
        weightKg: 4.2, // identical
        physicalExam: { ojos: { status: "normal" }, piel: { notes: "Prurito", status: "abnormal" } }, // equivalent
        heartRateBpm: 128, // changed
      });
      expect(updated.version).toBe(2);
      const rows = await auditRows(tx, c.id);
      expect(rows.map((r) => r.action)).toEqual(["CREATE", "UPDATE"]);
      expect(rows[1].changes).toEqual({ heartRateBpm: { from: REDACTED, to: REDACTED } });
    });
  });
});

describe("timestamps on close (veterinaria_test)", () => {
  it("closedAt and updatedAt come from the same server clock, in order; the audit row is consistent", async () => {
    await inRollback(async (tx, f) => {
      const c = await createConsultationDraft(f.writer, { patientId: f.activePatient, ...complete });
      const before = Date.now();
      const closed = await closeConsultation(f.writer, { id: c.id, expectedVersion: 1 });
      const after = Date.now();

      const closedAt = closed.closedAt!.getTime();
      const updatedAt = closed.updatedAt.getTime();
      expect(closedAt).toBeGreaterThanOrEqual(before - 1);
      expect(updatedAt).toBeLessThanOrEqual(after + 1);
      expect(closedAt).toBeLessThanOrEqual(updatedAt);
      expect(updatedAt - closedAt).toBeLessThan(1_000);
      expect(closed.createdAt.getTime()).toBeLessThanOrEqual(closedAt);

      const [, closeRow] = await auditRows(tx, c.id);
      // The audit row records exactly the stored closedAt.
      expect(closeRow.changes).toMatchObject({ closedAt: { from: null, to: closed.closedAt!.toISOString() } });
      // Its own createdAt is written in the same transaction; generous bound for clock / transaction-start differences.
      expect(Math.abs(closeRow.createdAt.getTime() - closedAt)).toBeLessThan(5_000);
    });
  });
});

describe("test isolation mechanics (veterinaria_test)", () => {
  it("runAudited nests as a SAVEPOINT on the test transaction: same connection, same transaction id", async () => {
    await inRollback(async (tx, f) => {
      await createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: RUN_TAG }); // assigns a transaction id
      const ident = (client: Tx) =>
        client.$queryRaw<{ pid: number; xid: string }[]>`SELECT pg_backend_pid() AS pid, pg_current_xact_id()::text AS xid`;
      const [outer] = await ident(tx);
      const [inner] = await runAudited(async (atx) => ident(atx as unknown as Tx));
      expect(inner).toEqual(outer);
    });
  });

  it("an error inside withRollback rolls everything back and leaves the router clean", async () => {
    const failure = new Error("fallo de la prueba");
    let id = "";
    await expect(
      inRollback(async (_tx, f) => {
        id = (await createConsultationDraft(f.writer, { patientId: f.activePatient, chiefComplaint: RUN_TAG })).id;
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(router.isOpen()).toBe(false);
    expect(router.isActive()).toBe(false);
    expect(await prisma.consultation.count({ where: { id } })).toBe(0);
    await expect(prisma.consultation.updateMany({ where: { id }, data: { plan: "x" } })).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    // The next test transaction works normally.
    await inRollback(async (tx) => {
      expect(await tx.consultation.count({ where: { id } })).toBe(0);
    });
  });

  it("refuses direct writes outside withRollback", async () => {
    await expect(prisma.$executeRaw`UPDATE consultations SET plan = 'x' WHERE false`).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    await expect(prisma.role.create({ data: { key: `${RUN_TAG}-role`, name: "x" } })).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    expect(await prisma.role.count({ where: { key: `${RUN_TAG}-role` } })).toBe(0);
  });

  it("refuses a concurrent withRollback instead of sharing the transaction", async () => {
    let release!: () => void;
    const first = inRollback(() => new Promise<void>((resolve) => (release = resolve)));
    await expect(inRollback(async () => undefined)).rejects.toThrow(CONCURRENT_ROLLBACK_MESSAGE);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    release();
    await expect(first).resolves.toBeUndefined();
    expect(router.isActive()).toBe(false);
  });
});

describe("isolation", () => {
  it("left no rows behind in veterinaria_test", async () => {
    expect(await prisma.consultation.count({ where: { chiefComplaint: { startsWith: RUN_TAG } } })).toBe(0);
    expect(await prisma.user.count({ where: { name: { startsWith: RUN_TAG } } })).toBe(0);
  });
});
