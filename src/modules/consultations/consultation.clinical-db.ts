/**
 * Clinical integration tests for the Consultation schema and its audited writes.
 *
 * Run ONLY with `npm run test:clinical-db` (vitest.clinical.config.mts), which
 * loads `.env.test` and aborts unless the database is `veterinaria_test`. The
 * check is repeated below before Prisma is imported.
 *
 * Requires `veterinaria_test` migrated (`prisma migrate deploy`); no seed is
 * needed. All data is synthetic and created inside transactions that always
 * roll back, so nothing is left behind.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ConsultationStatus, PatientSpecies } from "@/generated/prisma/enums";
import { REDACTED } from "@/lib/audit/diff";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "@/lib/audit/errors";
import type { AuditContext, AuditedCreateData, AuditTx } from "@/lib/audit/types";
import type { SessionUser } from "@/lib/auth/types";
import { normalizeText } from "@/lib/text/normalize";
import { assertServerDatabase, assertTestDatabaseUrl } from "@/test/test-db-guard";

// No connection: checks the target for the active profile (legacy or verified isolated) before Prisma is loaded.
const EXPECTED_DATABASE = assertTestDatabaseUrl(process.env.DATABASE_URL);

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => {
    throw new Error("outside a request");
  },
}));

const { prisma } = await import("@/lib/prisma");
const { auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate, runAudited } = await import(
  "@/lib/audit/audited"
);

afterAll(() => prisma.$disconnect());

// Last layer: ask the server itself (read-only) before any test writes.
const [server] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
if (server?.db !== EXPECTED_DATABASE) {
  await prisma.$disconnect();
  assertServerDatabase(server?.db, EXPECTED_DATABASE);
}

class Rollback extends Error {}

type Fixtures = { actor: SessionUser; ctx: AuditContext; patientId: string };

/** Synthetic role, veterinarian, owner (Person) and patient, inside the transaction. */
async function seed(tx: AuditTx): Promise<Fixtures> {
  const tag = randomUUID();
  const role = await tx.role.create({ data: { key: `test-${tag}`, name: "Rol de prueba" } });
  const user = await tx.user.create({
    data: { name: "Dra. Prueba", email: `vet-${tag}@test.invalid`, roleId: role.id },
  });
  const owner = await tx.person.create({
    data: {
      firstNames: "Propietario",
      lastNames: "De Prueba",
      nameNorm: normalizeText("Propietario De Prueba"),
      email: `owner-${tag}@test.invalid`,
      phone: "00000000",
      createdById: user.id,
    },
  });
  const patient = await tx.patient.create({
    data: {
      // Synthetic, canonical (uppercase) and unique per fixture; never an auto `YYYY-n` number.
      fileNumber: `T-${tag.slice(0, 8).toUpperCase()}`,
      name: "Paciente de prueba",
      nameNorm: normalizeText("Paciente de prueba"),
      species: PatientSpecies.DOG,
      ownerId: owner.id,
      createdById: user.id,
    },
  });
  const actor: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    active: true,
    role: { key: role.key, name: role.name },
    permissions: [],
  };
  return { actor, ctx: { actor }, patientId: patient.id };
}

/** Runs `fn` with fresh fixtures in a transaction that always rolls back. */
async function inRollback(fn: (tx: AuditTx, f: Fixtures) => Promise<void>) {
  await expect(
    runAudited(async (tx) => {
      await fn(tx, await seed(tx));
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

/** Runs `fn` expecting the database to abort the transaction; returns the error. */
async function txError(fn: (tx: AuditTx, f: Fixtures) => Promise<unknown>): Promise<unknown> {
  const error = await runAudited(async (tx) => {
    await fn(tx, await seed(tx));
    throw new Rollback();
  }).catch((caught: unknown) => caught);
  expect(error).not.toBeInstanceOf(Rollback);
  return error;
}

/** Error text plus Prisma's `meta`, for matching constraint names. */
function describeError(error: unknown): string {
  const meta = (error as { meta?: unknown } | null)?.meta;
  return `${String(error)} ${JSON.stringify(meta ?? {})}`;
}

function createDraft(tx: AuditTx, f: Fixtures, data: Partial<AuditedCreateData<"Consultation">> = {}) {
  return auditedCreate(tx, f.ctx, "Consultation", { patientId: f.patientId, veterinarianId: f.actor.id, ...data });
}

function close(tx: AuditTx, f: Fixtures, id: string, expectedVersion: number) {
  return auditedUpdate(
    tx,
    f.ctx,
    "Consultation",
    id,
    {
      status: ConsultationStatus.CLOSED,
      closedAt: new Date(),
      chiefComplaint: "Vómito",
      diagnosis: "Gastritis",
      plan: "Dieta blanda",
    },
    { expectedVersion },
  );
}

function auditRows(tx: AuditTx, entityId: string) {
  return tx.auditLog.findMany({ where: { entityType: "Consultation", entityId }, orderBy: { createdAt: "asc" } });
}

describe("Consultation: creation and relations", () => {
  it("creates an incomplete DRAFT with defaults", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      expect(c).toMatchObject({
        status: ConsultationStatus.DRAFT,
        version: 1,
        clinicalDataVersion: 1,
        closedAt: null,
        deletedAt: null,
        chiefComplaint: null,
        diagnosis: null,
        plan: null,
        weightKg: null,
        physicalExam: null,
        createdById: f.actor.id,
        updatedById: f.actor.id,
      });
      expect(c.attendedAt).toBeInstanceOf(Date);
    });
  });

  it("keeps attendedAt independent of createdAt", async () => {
    await inRollback(async (tx, f) => {
      const attendedAt = new Date("2026-01-10T15:30:00.000Z");
      const c = await createDraft(tx, f, { attendedAt });
      expect(c.attendedAt.toISOString()).toBe(attendedAt.toISOString());
      expect(c.createdAt.getTime()).not.toBe(attendedAt.getTime());
    });
  });

  it("links the patient, veterinarian, creator and last editor", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const loaded = await tx.consultation.findUniqueOrThrow({
        where: { id: c.id },
        include: { patient: true, veterinarian: true, createdBy: true, updatedBy: true },
      });
      expect(loaded.patient.id).toBe(f.patientId);
      expect(loaded.veterinarian.id).toBe(f.actor.id);
      expect(loaded.createdBy.id).toBe(f.actor.id);
      expect(loaded.updatedBy.id).toBe(f.actor.id);

      const patient = await tx.patient.findUniqueOrThrow({ where: { id: f.patientId }, include: { consultations: true } });
      expect(patient.consultations.map((x) => x.id)).toEqual([c.id]);
    });
  });

  it("rejects a non-existent patient", async () => {
    const error = await txError((tx, f) => createDraft(tx, f, { patientId: randomUUID() }));
    expect(error).toMatchObject({ code: "P2003" });
    expect(describeError(error)).toMatch(/patientId/);
  });

  it("rejects a non-existent veterinarian", async () => {
    const error = await txError((tx, f) => createDraft(tx, f, { veterinarianId: randomUUID() }));
    expect(error).toMatchObject({ code: "P2003" });
    expect(describeError(error)).toMatch(/veterinarianId/);
  });

  it("rejects an actor that isn't a user", async () => {
    const error = await txError((tx, f) =>
      auditedCreate(tx, { actor: { ...f.actor, id: randomUUID() } }, "Consultation", {
        patientId: f.patientId,
        veterinarianId: f.actor.id,
      }),
    );
    expect(error).toMatchObject({ code: "P2003" });
  });
});

describe("Consultation: audit log", () => {
  it("logs CREATE in the same transaction, redacting clinical values", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f, {
        chiefComplaint: "Vómito desde ayer",
        weightKg: 4.2,
        physicalExam: { digestive: { status: "abnormal", notes: "Dolor abdominal" } },
      });
      const [row, ...rest] = await auditRows(tx, c.id);
      expect(rest).toHaveLength(0);
      expect(row).toMatchObject({ action: "CREATE", actorId: f.actor.id });

      // The record is identified by the audit metadata, not by `changes`.
      expect(row).toMatchObject({ entityType: "Consultation", entityId: c.id });

      const changes = row.changes as Record<string, { from: unknown; to: unknown }>;
      expect(changes.status).toEqual({ from: null, to: ConsultationStatus.DRAFT });
      expect(changes.attendedAt).toEqual({ from: null, to: c.attendedAt.toISOString() });
      expect(changes.patientId).toEqual({ from: null, to: REDACTED });
      expect(changes.veterinarianId).toEqual({ from: null, to: REDACTED });
      expect(changes.chiefComplaint).toEqual({ from: null, to: REDACTED });
      expect(changes.weightKg).toEqual({ from: null, to: REDACTED });
      expect(changes.physicalExam).toEqual({ from: null, to: REDACTED });
      expect(changes).not.toHaveProperty("id");
      expect(changes).not.toHaveProperty("version");
      expect(changes).not.toHaveProperty("diagnosis"); // null -> null is not a change
      const serialized = JSON.stringify(changes);
      expect(serialized).not.toMatch(/Vómito|Dolor|4\.2/);
      expect(serialized).not.toContain(f.patientId);
      expect(serialized).not.toContain(f.actor.id);
    });
  });

  it("logs UPDATE with only the changed fields, redacted", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f, { diagnosis: "Otitis" });
      await auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "Otitis externa" }, { expectedVersion: 1 });
      const rows = await auditRows(tx, c.id);
      expect(rows.map((r) => r.action)).toEqual(["CREATE", "UPDATE"]);
      expect(rows[1].changes).toEqual({ diagnosis: { from: REDACTED, to: REDACTED } });
    });
  });

  it("leaves neither the consultation nor its audit row when the transaction fails", async () => {
    let id = "";
    await expect(
      runAudited(async (tx) => {
        const c = await createDraft(tx, await seed(tx));
        id = c.id;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(id).not.toBe("");
    expect(await prisma.consultation.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.auditLog.count({ where: { entityType: "Consultation", entityId: id } })).toBe(0);
  });
});

describe("Consultation: optimistic concurrency", () => {
  it("increments the version on each audited write", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const v2 = await auditedUpdate(tx, f.ctx, "Consultation", c.id, { subjective: "Decaído" }, { expectedVersion: 1 });
      const v3 = await auditedUpdate(tx, f.ctx, "Consultation", c.id, { objective: "Mucosas rosadas" }, { expectedVersion: 2 });
      expect([v2.version, v3.version]).toEqual([2, 3]);
    });
  });

  it("rejects a stale version without writing or logging", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "A" }, { expectedVersion: 1 });

      const error = await auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "B" }, { expectedVersion: 1 }).catch(
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(StaleVersionError);
      expect(error).toMatchObject({ expectedVersion: 1, currentVersion: 2 });

      const current = await tx.consultation.findUniqueOrThrow({ where: { id: c.id } });
      expect(current).toMatchObject({ diagnosis: "A", version: 2 });
      expect((await auditRows(tx, c.id)).map((r) => r.action)).toEqual(["CREATE", "UPDATE"]);
    });
  });

  it("requires expectedVersion for consultations", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await expect(auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "A" })).rejects.toThrow(
        /pass expectedVersion/,
      );
    });
  });

  it("reports a missing consultation as not found", async () => {
    await inRollback(async (tx, f) => {
      await expect(
        auditedUpdate(tx, f.ctx, "Consultation", randomUUID(), { diagnosis: "A" }, { expectedVersion: 1 }),
      ).rejects.toBeInstanceOf(AuditedRecordNotFoundError);
    });
  });

  it("reports a deactivated consultation as deactivated, even with the right version", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const deactivated = await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      await expect(
        auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "A" }, { expectedVersion: deactivated.version }),
      ).rejects.toBeInstanceOf(AuditedRecordDeactivatedError);
    });
  });
});

describe("Consultation: deactivation and hard delete", () => {
  it("deactivates logically, bumps the version and logs it", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const deactivated = await auditedDeactivate(tx, f.ctx, "Consultation", c.id, { expectedVersion: 1 });
      expect(deactivated.deletedAt).toBeInstanceOf(Date);
      expect(deactivated.version).toBe(2);
      expect(await tx.consultation.count({ where: { id: c.id } })).toBe(1);

      const row = (await auditRows(tx, c.id)).at(-1);
      expect(row?.action).toBe("DEACTIVATE");
      expect(row?.changes).toEqual({ deletedAt: { from: null, to: deactivated.deletedAt!.toISOString() } });
    });
  });

  it("refuses to deactivate twice", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      await expect(auditedDeactivate(tx, f.ctx, "Consultation", c.id)).rejects.toBeInstanceOf(
        AuditedRecordDeactivatedError,
      );
    });
  });

  it("reactivates a deactivated draft", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      const reactivated = await auditedReactivate(tx, f.ctx, "Consultation", c.id);
      expect(reactivated.deletedAt).toBeNull();
      expect((await auditRows(tx, c.id)).map((r) => r.action)).toEqual(["CREATE", "DEACTIVATE", "REACTIVATE"]);
    });
  });

  it("is refused by the Prisma client", async () => {
    await expect(prisma.consultation.delete({ where: { id: randomUUID() } })).rejects.toThrow(/never hard-deleted/);
    await expect(prisma.consultation.deleteMany({ where: { id: randomUUID() } })).rejects.toThrow(/never hard-deleted/);
  });

  it("is refused by the database", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await tx.$executeRaw`DELETE FROM "consultations" WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/never hard-deleted/);
  });
});

describe("Consultation: closing and read-only", () => {
  it("closes a draft", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const closed = await close(tx, f, c.id, 1);
      expect(closed.status).toBe(ConsultationStatus.CLOSED);
      expect(closed.closedAt).toBeInstanceOf(Date);
      const row = (await auditRows(tx, c.id)).at(-1);
      expect(row?.changes).toMatchObject({ status: { from: ConsultationStatus.DRAFT, to: ConsultationStatus.CLOSED } });
    });
  });

  it("rejects CLOSED without closedAt", async () => {
    const error = await txError((tx, f) => createDraft(tx, f, { status: ConsultationStatus.CLOSED }));
    expect(describeError(error)).toMatch(/consultations_closed_at_matches_status/);
  });

  it("rejects closedAt on a DRAFT", async () => {
    const error = await txError((tx, f) => createDraft(tx, f, { closedAt: new Date() }));
    expect(describeError(error)).toMatch(/consultations_closed_at_matches_status/);
  });

  it("rejects editing a closed consultation", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await auditedUpdate(tx, f.ctx, "Consultation", c.id, { diagnosis: "Otro" }, { expectedVersion: 2 });
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("rejects reopening a closed consultation", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await auditedUpdate(
        tx,
        f.ctx,
        "Consultation",
        c.id,
        { status: ConsultationStatus.DRAFT, closedAt: null },
        { expectedVersion: 2 },
      );
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("allows the audited deactivation of a closed consultation, logged with the stored time", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      const deactivated = await auditedDeactivate(tx, f.ctx, "Consultation", c.id, { expectedVersion: 2 });
      expect(deactivated).toMatchObject({ status: ConsultationStatus.CLOSED, diagnosis: "Gastritis", version: 3 });
      expect(deactivated.deletedAt).toBeInstanceOf(Date);
      expect(deactivated.updatedAt.getTime()).toBe(deactivated.deletedAt!.getTime());

      const row = (await auditRows(tx, c.id)).at(-1);
      expect(row?.action).toBe("DEACTIVATE");
      expect(row?.changes).toEqual({ deletedAt: { from: null, to: deactivated.deletedAt!.toISOString() } });
    });
  });

  it("stamps a closed consultation's deactivation with server time, ignoring the value sent", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      const [row] = await tx.$queryRaw<{ deletedAt: Date; updatedAt: Date }[]>`
        UPDATE "consultations"
        SET "deletedAt" = '2000-01-01', "updatedAt" = '2000-01-01', "version" = "version" + 1
        WHERE "id" = ${c.id}
        RETURNING "deletedAt", "updatedAt"`;
      expect(row.deletedAt.getUTCFullYear()).not.toBe(2000);
      expect(row.updatedAt.getTime()).toBe(row.deletedAt.getTime());
    });
  });

  it("rejects deactivating a closed consultation twice", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      // The helper would refuse first; go around it to reach the trigger.
      await tx.$executeRaw`UPDATE "consultations" SET "deletedAt" = now(), "version" = "version" + 1 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("rejects reactivating a deactivated closed consultation", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      await auditedReactivate(tx, f.ctx, "Consultation", c.id);
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("rejects bookkeeping-only updates on a closed consultation (no deactivation)", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await tx.$executeRaw`
        UPDATE "consultations" SET "updatedAt" = now(), "updatedById" = ${f.actor.id}, "version" = "version" + 1
        WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("rejects smuggling an edit into the deactivation (raw SQL)", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      await tx.$executeRaw`
        UPDATE "consultations" SET "deletedAt" = now(), "diagnosis" = 'Otro', "version" = "version" + 1
        WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/read-only/);
  });

  it("rejects closing a deactivated draft", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await auditedDeactivate(tx, f.ctx, "Consultation", c.id);
      await tx.$executeRaw`
        UPDATE "consultations" SET "status" = 'CLOSED', "closedAt" = now(), "version" = "version" + 1
        WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/can't be closed/);
  });

  it("rejects closing and deactivating in the same statement", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await tx.$executeRaw`
        UPDATE "consultations"
        SET "status" = 'CLOSED', "closedAt" = now(), "deletedAt" = now(), "version" = "version" + 1
        WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/can't be closed/);
  });
});

describe("Consultation: version invariant (database)", () => {
  it("rejects an update that doesn't bump the version by one", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await tx.$executeRaw`UPDATE "consultations" SET "diagnosis" = 'A' WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/version must go from 1 to 2/);
  });

  it("rejects skipping versions", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await tx.$executeRaw`UPDATE "consultations" SET "diagnosis" = 'A', "version" = 5 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(/version must go from 1 to 2/);
  });
});

/**
 * Requires migration 20261115200000_consultations_identity_immutable.
 * Raw SQL bumps the version by one, so only the identity rule can fail.
 */
describe("Consultation: identity is immutable (database)", () => {
  const IMMUTABLE = /identity of consultation .* is immutable/;

  /** A second user and patient, to point the identity columns somewhere valid. */
  async function others(tx: AuditTx) {
    const tag = randomUUID();
    const role = await tx.role.create({ data: { key: `test-${tag}`, name: "Rol de prueba" } });
    const user = await tx.user.create({ data: { name: "Dr. Otro", email: `other-${tag}@test.invalid`, roleId: role.id } });
    const owner = await tx.person.create({
      data: {
        firstNames: "Otro",
        lastNames: "Propietario",
        nameNorm: normalizeText("Otro Propietario"),
        email: `owner-${tag}@test.invalid`,
        phone: "00000000",
        createdById: user.id,
      },
    });
    const patient = await tx.patient.create({
      data: {
        fileNumber: `T-${tag.slice(0, 8).toUpperCase()}`,
        name: "Otro paciente",
        nameNorm: normalizeText("Otro paciente"),
        species: PatientSpecies.CAT,
        ownerId: owner.id,
        createdById: user.id,
      },
    });
    return { userId: user.id, patientId: patient.id };
  }

  it("rejects changing the responsible veterinarian of a DRAFT", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      const o = await others(tx);
      await tx.$executeRaw`
        UPDATE "consultations" SET "veterinarianId" = ${o.userId}, "version" = "version" + 1 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });

  it("rejects moving a DRAFT to another patient", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      const o = await others(tx);
      await tx.$executeRaw`
        UPDATE "consultations" SET "patientId" = ${o.patientId}, "version" = "version" + 1 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });

  it("rejects changing the creator of a DRAFT", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      const o = await others(tx);
      await tx.$executeRaw`
        UPDATE "consultations" SET "createdById" = ${o.userId}, "version" = "version" + 1 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });

  it("rejects back-dating the creation of a DRAFT", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await tx.$executeRaw`
        UPDATE "consultations" SET "createdAt" = '2000-01-01T00:00:00Z', "version" = "version" + 1 WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });

  it("rejects an identity change through the audited helper too (no service in between)", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      const o = await others(tx);
      // Bypasses the service's narrowed types on purpose: the database is the last line.
      await auditedUpdate(tx, f.ctx, "Consultation", c.id, { veterinarianId: o.userId }, { expectedVersion: 1 });
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });

  it("still allows another user to edit and close a DRAFT, keeping the identity", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f);
      const o = await others(tx);
      const otherActor: SessionUser = { ...f.actor, id: o.userId, name: "Dr. Otro" };
      await auditedUpdate(tx, { actor: otherActor }, "Consultation", c.id, { plan: "Control" }, { expectedVersion: 1 });
      await close(tx, { ...f, actor: otherActor, ctx: { actor: otherActor } }, c.id, 2);

      const row = await tx.consultation.findUniqueOrThrow({
        where: { id: c.id },
        select: { status: true, veterinarianId: true, patientId: true, createdById: true, updatedById: true, createdAt: true },
      });
      expect(row).toEqual({
        status: ConsultationStatus.CLOSED,
        veterinarianId: f.actor.id,
        patientId: f.patientId,
        createdById: f.actor.id,
        updatedById: o.userId,
        createdAt: c.createdAt,
      });
    });
  });

  it("keeps the closed-consultation rules: identity changes on a CLOSED row are still rejected", async () => {
    const error = await txError(async (tx, f) => {
      const c = await createDraft(tx, f);
      await close(tx, f, c.id, 1);
      const o = await others(tx);
      await tx.$executeRaw`
        UPDATE "consultations" SET "veterinarianId" = ${o.userId}, "deletedAt" = now(), "version" = "version" + 1
        WHERE "id" = ${c.id}`;
    });
    expect(describeError(error)).toMatch(IMMUTABLE);
  });
});

describe("Consultation: JSON sections", () => {
  it("accepts objects and rejects other JSON types", async () => {
    await inRollback(async (tx, f) => {
      const c = await createDraft(tx, f, { physicalExam: { skin: { status: "normal" } }, extraData: {} });
      expect(c.physicalExam).toEqual({ skin: { status: "normal" } });
    });
    const error = await txError((tx, f) => createDraft(tx, f, { physicalExam: ["not", "an", "object"] }));
    expect(describeError(error)).toMatch(/consultations_physical_exam_is_object/);
  });
});
