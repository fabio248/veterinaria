/**
 * «Iniciar atención» creates the visit's consultation draft; «Marcar como
 * atendido» closes it and finishes the visit in one transaction, or does
 * neither when required fields are blank. Real PostgreSQL (test database
 * only), each test inside a transaction that is rolled back.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PatientSpecies, VisitReason } from "@/generated/prisma/enums";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { normalizeText } from "@/lib/text/normalize";
import { assertServerDatabase, assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";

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
  return { ...actual, prisma: router.client };
});

const { prisma } = await import("@/lib/prisma");
const { queueService } = await import("./service/queue.service");
const consultations = await import("@/modules/consultations/service/consultation.service");
const { DomainError } = await import("@/lib/errors");

type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
type Tx = TransactionOf<typeof prisma>;

afterAll(() => prisma.$disconnect());

const [server] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
if (server?.db !== EXPECTED_DATABASE) {
  await prisma.$disconnect();
  assertServerDatabase(server?.db, EXPECTED_DATABASE);
}

/** Midday of the far-future test clinic day (never a real queue day). */
const NOW = new Date("2099-01-15T18:00:00Z");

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
      name: "Toby",
      nameNorm: normalizeText("Toby"),
      species: PatientSpecies.DOG,
      ownerId: owner.id,
      createdById: user.id,
    },
  });
  const day = await tx.clinicDay.create({ data: { date: new Date("2099-01-15T00:00:00Z") } });
  const entry = await tx.queueEntry.create({
    data: {
      clinicDayId: day.id,
      patientId: patient.id,
      broughtById: owner.id,
      turnNumber: 1,
      sortKey: 1,
      reasons: [VisitReason.CONSULTATION],
      status: "WAITING",
      createdById: user.id,
    },
  });
  const vet = sessionUser(user.id, ["queue:manage", "consultations:read", "consultations:write", "patients:read"]);
  return { vet, patientId: patient.id, entryId: entry.id };
}

function inRollback(fn: (tx: Tx, f: Awaited<ReturnType<typeof fixtures>>) => Promise<void>) {
  return router.withRollback(async (tx) => fn(tx, await fixtures(tx)));
}

const act = (f: { vet: SessionUser; entryId: string }, action: "start" | "release" | "finish") =>
  queueService.act(f.entryId, action, { actor: f.vet }, {}, NOW);

async function visitDraft(tx: Tx, entryId: string) {
  const visit = await tx.visit.findUniqueOrThrow({ where: { queueEntryId: entryId }, include: { consultation: true } });
  return { visit, consultation: visit.consultation };
}

describe("«Iniciar atención» creates the visit's draft", () => {
  it("creates an empty DRAFT for the visit, with the actor as veterinarian, audited", async () => {
    await inRollback(async (tx, f) => {
      await act(f, "start");
      const { visit, consultation } = await visitDraft(tx, f.entryId);
      expect(consultation).toMatchObject({ status: "DRAFT", patientId: f.patientId, veterinarianId: f.vet.id, chiefComplaint: null });
      const created = await tx.auditLog.findFirstOrThrow({ where: { entityType: "Consultation", entityId: consultation!.id } });
      expect(created).toMatchObject({ action: "CREATE", actorId: f.vet.id });
      expect(visit.status).toBe("IN_PROGRESS");
    });
  });

  it("«Devolver a la cola» keeps the draft and restarting continues the same one", async () => {
    await inRollback(async (tx, f) => {
      await act(f, "start");
      const first = (await visitDraft(tx, f.entryId)).consultation!;
      await consultations.updateConsultationDraft(f.vet, { id: first.id, expectedVersion: first.version, chiefComplaint: "Vómitos" });
      await act(f, "release");
      expect((await visitDraft(tx, f.entryId)).consultation).toMatchObject({ id: first.id, status: "DRAFT", chiefComplaint: "Vómitos" });

      await act(f, "start");
      const again = (await visitDraft(tx, f.entryId)).consultation!;
      expect(again.id).toBe(first.id);
      expect(await tx.consultation.count({ where: { patientId: f.patientId } })).toBe(1);
    });
  });

  it("without consultation permissions the visit still starts, with no draft", async () => {
    await inRollback(async (tx, f) => {
      await queueService.act(f.entryId, "start", { actor: sessionUser(f.vet.id, ["queue:manage"]) }, {}, NOW);
      expect((await visitDraft(tx, f.entryId)).consultation).toBeNull();
    });
  });
});

describe("«Marcar como atendido» closes the consultation too, atomically", () => {
  it("closes the draft and finishes the visit in one step, both audited", async () => {
    await inRollback(async (tx, f) => {
      await act(f, "start");
      const draft = (await visitDraft(tx, f.entryId)).consultation!;
      await consultations.updateConsultationDraft(f.vet, {
        id: draft.id,
        expectedVersion: draft.version,
        chiefComplaint: "Vómitos",
        diagnosis: "Gastritis",
        plan: "Dieta blanda",
      });

      const result = await act(f, "finish");
      expect(result.entry.status).toBe("DONE");
      const { visit, consultation } = await visitDraft(tx, f.entryId);
      expect(consultation).toMatchObject({ status: "CLOSED", chiefComplaint: "Vómitos" });
      expect(consultation!.closedAt).toBeInstanceOf(Date);
      expect(visit.status).toBe("COMPLETED");
      const closing = await tx.auditLog.findFirstOrThrow({ where: { entityType: "Consultation", entityId: draft.id, action: "UPDATE" }, orderBy: { createdAt: "desc" } });
      expect(closing.changes).toMatchObject({ status: { from: "DRAFT", to: "CLOSED" } });
      expect(await tx.auditLog.count({ where: { entityType: "Visit", entityId: visit.id, action: "UPDATE" } })).toBe(1);
    });
  });

  it("with required fields blank: neither closes nor finishes, and lists the blank fields", async () => {
    await inRollback(async (tx, f) => {
      await act(f, "start");
      const draft = (await visitDraft(tx, f.entryId)).consultation!;
      await consultations.updateConsultationDraft(f.vet, { id: draft.id, expectedVersion: draft.version, chiefComplaint: "Vómitos" });

      const refused = await act(f, "finish").catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(DomainError);
      expect(refused).toMatchObject({
        code: "CONSULTATION_INCOMPLETE",
        details: {
          consultationId: draft.id,
          missing: [
            { key: "diagnosis", label: "A — Diagnóstico", configurable: false },
            { key: "plan", label: "P — Plan", configurable: false },
          ],
        },
      });
    });
    // The refusal rolled its own transaction back: checked in a fresh one.
    await inRollback(async (tx, f) => {
      await act(f, "start");
      await act(f, "finish").catch(() => undefined);
      const entry = await tx.queueEntry.findUniqueOrThrow({ where: { id: f.entryId } });
      expect(entry.status).toBe("IN_CONSULTATION");
      const { visit, consultation } = await visitDraft(tx, f.entryId);
      expect(visit.status).toBe("IN_PROGRESS");
      expect(consultation!.status).toBe("DRAFT");
    });
  });

  it("someone without consultation permissions can't finish a visit that has a draft", async () => {
    await inRollback(async (_tx, f) => {
      await act(f, "start");
      const refused = await queueService.act(f.entryId, "finish", { actor: sessionUser(f.vet.id, ["queue:manage"]) }, {}, NOW).catch((error: unknown) => error);
      expect(refused).toMatchObject({ code: "FORBIDDEN" });
    });
  });
});

describe("the visit's consultation when «Iniciar atención» was pressed by someone without consultation permissions", () => {
  // Recepción (queue:manage only) starts the visit: no draft. The vet writes the notes later.
  const reception = (f: { vet: SessionUser }) => sessionUser(f.vet.id, ["queue:manage"]);
  const startAsReception = (f: { vet: SessionUser; entryId: string }) =>
    queueService.act(f.entryId, "start", { actor: reception(f) }, {}, NOW);

  it("the vet's «Nueva consulta» belongs to the visit, and «Marcar como atendido» checks and closes it", async () => {
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      const created = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, chiefComplaint: "Vómitos" });
      const { visit, consultation } = await visitDraft(tx, f.entryId);
      expect(consultation).toMatchObject({ id: created.id, status: "DRAFT", visitId: visit.id });

      const refused = await act(f, "finish").catch((error: unknown) => error);
      expect(refused).toMatchObject({ code: "CONSULTATION_INCOMPLETE", details: { consultationId: created.id } });
    });
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      const created = await consultations.createConsultationDraft(f.vet, {
        patientId: f.patientId,
        chiefComplaint: "Vómitos",
        diagnosis: "Gastritis",
        plan: "Dieta blanda",
      });
      expect((await act(f, "finish")).entry.status).toBe("DONE");
      expect(await tx.consultation.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: "CLOSED" });
    });
  });

  it("a consultation closed in one step («Cerrar consulta») belongs to the visit; finishing then just completes it", async () => {
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      const closed = await consultations.createClosedConsultation(f.vet, {
        patientId: f.patientId,
        chiefComplaint: "Control",
        diagnosis: "Sano",
        plan: "Nada",
      });
      expect((await visitDraft(tx, f.entryId)).consultation).toMatchObject({ id: closed.id, status: "CLOSED" });
      expect((await act(f, "finish")).entry.status).toBe("DONE");
    });
  });

  it("only one consultation per visit: a second «Nueva consulta» is not linked", async () => {
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      const first = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId });
      const second = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId });
      expect((await visitDraft(tx, f.entryId)).consultation!.id).toBe(first.id);
      expect(await tx.consultation.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({ visitId: null });
    });
  });

  it("a draft written while the visit was back in the queue is adopted when it restarts, and checked on finish", async () => {
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      await queueService.act(f.entryId, "release", { actor: reception(f) }, {}, NOW);
      // No visit in progress: the draft is not linked yet.
      const draft = await consultations.createConsultationDraft(f.vet, { patientId: f.patientId, chiefComplaint: "Cojera" });
      expect(draft.visitId).toBeNull();

      await startAsReception(f);
      const { visit, consultation } = await visitDraft(tx, f.entryId);
      expect(consultation).toMatchObject({ id: draft.id, visitId: visit.id });
      const linked = await tx.auditLog.findFirstOrThrow({ where: { entityType: "Consultation", entityId: draft.id, action: "UPDATE" } });
      expect(linked).toMatchObject({ actorId: f.vet.id, changes: { visitId: { from: null, to: visit.id } } });

      const refused = await act(f, "finish").catch((error: unknown) => error);
      expect(refused).toMatchObject({ code: "CONSULTATION_INCOMPLETE", details: { consultationId: draft.id } });
    });
  });

  it("«Marcar como atendido» adopts an unlinked draft of the visit too (written before this rule existed)", async () => {
    await inRollback(async (tx, f) => {
      await startAsReception(f);
      const { visit } = await visitDraft(tx, f.entryId);
      // As if created before the link existed: the visit has no consultation, the draft no visit.
      const draft = await tx.consultation.create({
        data: { patientId: f.patientId, veterinarianId: f.vet.id, createdById: f.vet.id, updatedById: f.vet.id, chiefComplaint: "Tos", clinicalDataVersion: 1 },
      });
      const refused = await act(f, "finish").catch((error: unknown) => error);
      expect(refused).toMatchObject({ code: "CONSULTATION_INCOMPLETE", details: { consultationId: draft.id } });
      expect(visit.status).toBe("IN_PROGRESS");
    });
  });
});
