/**
 * Clinical integration tests of the read services (getConsultationById,
 * listPatientConsultations) against veterinaria_test.
 *
 * Run ONLY with `npm run test:clinical-db` (guarded to
 * 127.0.0.1:5433/veterinaria_test; re-checked below before Prisma loads).
 *
 * The services use the global `prisma` client. To keep every test inside a
 * transaction that rolls back, `@/lib/prisma` is replaced (in this file only)
 * by the test-only router in src/test/prisma-test-transaction.ts, which also
 * refuses any write outside a test transaction. Production code is unchanged.
 * All data is synthetic.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ConsultationStatus } from "@/generated/prisma/enums";
import type { SessionUser } from "@/lib/auth/types";
import { assertConnectedToClinicalTestDatabase, seedClinicalBase, sessionUser } from "@/test/clinical-fixtures";
import { assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";
import { CONSULTATION_PAGE_SIZE, CONSULTATION_PREVIEW_LENGTH } from "../constants";
import {
  ConsultationNotFoundError,
  ConsultationPatientNotFoundError,
  ConsultationValidationError,
} from "../errors";
import { encodeConsultationCursor } from "../schema/consultation.schema";
import type { ConsultationPage } from "../types";

// No connection: checks the target for the active profile (legacy or verified isolated) before Prisma is loaded.
const EXPECTED_DATABASE = assertTestDatabaseUrl(process.env.DATABASE_URL);

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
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
type Router = ReturnType<typeof import("@/test/prisma-test-transaction").createTransactionRouter<typeof prisma>>;
const router = routing.router as Router;
const { ForbiddenError } = await import("@/lib/auth/authorize");
const { getConsultationById, listClosedConsultationDetails, listPatientConsultations } = await import("./consultation.service");

afterAll(() => prisma.$disconnect());

await assertConnectedToClinicalTestDatabase(prisma, EXPECTED_DATABASE);

/** The interactive transaction client of the (extended) app client. */
type Tx = TransactionOf<typeof prisma>;

/** Marks this run's rows so the final check can prove nothing persisted. */
const RUN_TAG = `itest-${randomUUID()}`;

type Fixtures = {
  reader: SessionUser;
  vet: { id: string; name: string };
  activePatient: string;
  otherPatient: string;
  deactivatedPatient: string;
};

async function seed(tx: Tx): Promise<Fixtures> {
  const { users, patient } = await seedClinicalBase(tx, { vet: "Dra. Prueba" });
  const [active, other, deactivated] = [
    await patient("Activo"),
    await patient("Otro"),
    await patient("Desactivado", { deletedAt: new Date() }),
  ];
  return {
    reader: sessionUser(users.vet.id, users.vet.name, ["consultations:read"]),
    vet: { id: users.vet.id, name: users.vet.name },
    activePatient: active.id,
    otherPatient: other.id,
    deactivatedPatient: deactivated.id,
  };
}

type NewConsultation = {
  patientId: string;
  attendedAt: Date;
  status?: ConsultationStatus;
  deleted?: boolean;
  chiefComplaint?: string;
  diagnosis?: string | null;
  id?: string;
};

async function addConsultation(tx: Tx, f: Fixtures, c: NewConsultation): Promise<string> {
  const closed = c.status === ConsultationStatus.CLOSED;
  const row = await tx.consultation.create({
    data: {
      id: c.id,
      patientId: c.patientId,
      veterinarianId: f.vet.id,
      createdById: f.vet.id,
      updatedById: f.vet.id,
      attendedAt: c.attendedAt,
      status: c.status ?? ConsultationStatus.DRAFT,
      closedAt: closed ? new Date() : null,
      deletedAt: c.deleted ? new Date() : null,
      chiefComplaint: `${RUN_TAG} ${c.chiefComplaint ?? "Motivo"}`,
      diagnosis: c.diagnosis === undefined ? (closed ? "Diagnóstico" : null) : c.diagnosis,
      plan: closed ? "Plan" : null,
      subjective: "Anamnesis extensa que nunca debe aparecer en el historial.",
      weightKg: 4.2,
      physicalExam: { piel: { status: "normal" } },
    },
    select: { id: true },
  });
  return row.id;
}

/** Runs `fn` with fresh fixtures inside a transaction that always rolls back (src/test/prisma-test-transaction.ts). */
function withRollback(fn: (tx: Tx, f: Fixtures) => Promise<void>) {
  return router.withRollback(async (tx) => fn(tx, await seed(tx)));
}

/** Reference order computed by the database, independent of the repository. */
async function expectedOrder(tx: Tx, patientId: string, status?: ConsultationStatus): Promise<string[]> {
  const rows = status
    ? await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM consultations
        WHERE "patientId" = ${patientId} AND "deletedAt" IS NULL AND status = ${status}::"ConsultationStatus"
        ORDER BY "attendedAt" DESC, id DESC`
    : await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM consultations
        WHERE "patientId" = ${patientId} AND "deletedAt" IS NULL
        ORDER BY "attendedAt" DESC, id DESC`;
  return rows.map((row) => row.id);
}

/** Follows nextCursor to the end, returning every id in order. */
async function walk(actor: SessionUser, input: Record<string, unknown>): Promise<{ ids: string[]; pages: number }> {
  const ids: string[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const page: ConsultationPage = await listPatientConsultations(actor, { ...input, ...(cursor && { cursor }) });
    pages += 1;
    ids.push(...page.entries.map((entry) => entry.id));
    cursor = page.nextCursor ?? undefined;
    if (pages > 100) throw new Error("pagination did not terminate");
  } while (cursor);
  return { ids, pages };
}

const day = (iso: string) => new Date(`${iso}T15:00:00.000Z`);

describe("getConsultationById (veterinaria_test)", () => {
  it("returns an active consultation with clinical fields and basic veterinarian data only", async () => {
    await withRollback(async (tx, f) => {
      const id = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-10"), chiefComplaint: "Cojera" });
      const detail = await getConsultationById(f.reader, id);

      expect(Object.keys(detail).sort()).toEqual(
        [
          "id", "patientId", "status", "version", "attendedAt", "closedAt", "createdAt", "updatedAt",
          "chiefComplaint", "subjective", "objective", "diagnosis", "plan",
          "weightKg", "temperatureC", "heartRateBpm", "respiratoryRateRpm", "capillaryRefillSec",
          "clinicalDataVersion", "physicalExam", "extraData", "veterinarian",
          "reasons", "vaccines", "antiparasitic", "followUpDate", "mucousMembranes", "dehydration",
          // Dynamic expediente: configurable fields, their form version and the queue visit.
          "fieldValues", "formVersionId", "visitId", "visit",
        ].sort(),
      );
      expect(detail).toMatchObject({
        id,
        patientId: f.activePatient,
        status: ConsultationStatus.DRAFT,
        version: 1,
        chiefComplaint: `${RUN_TAG} Cojera`,
        weightKg: 4.2,
        physicalExam: { piel: { status: "normal" } },
        veterinarian: f.vet,
      });
      expect(Object.keys(detail.veterinarian).sort()).toEqual(["id", "name"]);
    });
  });

  it("is NOT_FOUND for a missing consultation", async () => {
    await withRollback(async (_tx, f) => {
      await expect(getConsultationById(f.reader, randomUUID())).rejects.toBeInstanceOf(ConsultationNotFoundError);
    });
  });

  it("is NOT_FOUND for a deactivated consultation", async () => {
    await withRollback(async (tx, f) => {
      const id = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-10"), deleted: true });
      await expect(getConsultationById(f.reader, id)).rejects.toMatchObject({ code: "NOT_FOUND", consultationId: id });
    });
  });

  it("denies an actor without the read permission", async () => {
    await withRollback(async (tx, f) => {
      const id = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-10") });
      const writer = sessionUser(f.vet.id, f.vet.name, ["consultations:write"]);
      await expect(getConsultationById(writer, id)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});

describe("listPatientConsultations (veterinaria_test)", () => {
  it("lists DRAFT and CLOSED, excluding deactivated rows and other patients, newest first", async () => {
    await withRollback(async (tx, f) => {
      const closed = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-03-01"), status: ConsultationStatus.CLOSED });
      const draft = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01") });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-04-01"), deleted: true });
      await addConsultation(tx, f, { patientId: f.otherPatient, attendedAt: day("2026-05-01") });

      const page = await listPatientConsultations(f.reader, { patientId: f.activePatient });
      expect(page.entries.map((e) => [e.id, e.status])).toEqual([
        [closed, ConsultationStatus.CLOSED],
        [draft, ConsultationStatus.DRAFT],
      ]);
      expect(page.nextCursor).toBeNull();
    });
  });

  it.each([ConsultationStatus.DRAFT, ConsultationStatus.CLOSED])("filters by status %s", async (status) => {
    await withRollback(async (tx, f) => {
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-03-01"), status: ConsultationStatus.CLOSED });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01") });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-01") });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-04-01"), status, deleted: true });

      const page = await listPatientConsultations(f.reader, { patientId: f.activePatient, status });
      expect(page.entries.every((e) => e.status === status)).toBe(true);
      expect(page.entries.map((e) => e.id)).toEqual(await expectedOrder(tx, f.activePatient, status));
      expect(page.entries).toHaveLength(status === ConsultationStatus.DRAFT ? 2 : 1);
    });
  });

  it("lists a deactivated patient's history", async () => {
    await withRollback(async (tx, f) => {
      const id = await addConsultation(tx, f, { patientId: f.deactivatedPatient, attendedAt: day("2026-01-10") });
      const page = await listPatientConsultations(f.reader, { patientId: f.deactivatedPatient });
      expect(page.entries.map((e) => e.id)).toEqual([id]);
    });
  });

  it("is PATIENT_NOT_FOUND for a missing patient", async () => {
    await withRollback(async (_tx, f) => {
      await expect(listPatientConsultations(f.reader, { patientId: randomUUID() })).rejects.toBeInstanceOf(
        ConsultationPatientNotFoundError,
      );
    });
  });

  it("returns an empty page for a patient without consultations", async () => {
    await withRollback(async (_tx, f) => {
      await expect(listPatientConsultations(f.reader, { patientId: f.otherPatient })).resolves.toEqual({ entries: [], nextCursor: null });
    });
  });

  it("denies an actor without the read permission", async () => {
    await withRollback(async (_tx, f) => {
      const noRead = sessionUser(f.vet.id, f.vet.name, ["consultations:write", "patients:write"]);
      await expect(listPatientConsultations(noRead, { patientId: f.activePatient })).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("denies an actor with patients:read but without consultations:read (history and detail)", async () => {
    await withRollback(async (tx, f) => {
      const id = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01") });
      const patientsOnly = sessionUser(f.vet.id, f.vet.name, ["patients:read", "patients:write"]);
      await expect(listPatientConsultations(patientsOnly, { patientId: f.activePatient })).rejects.toMatchObject({
        name: "ForbiddenError",
        permission: "consultations:read",
      });
      await expect(getConsultationById(patientsOnly, id)).rejects.toMatchObject({
        name: "ForbiddenError",
        permission: "consultations:read",
      });
    });
  });

  it("breaks ties on attendedAt by id DESC", async () => {
    await withRollback(async (tx, f) => {
      const same = day("2026-02-01");
      for (let i = 0; i < 4; i++) await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: same });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-03-01") });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-01") });

      const page = await listPatientConsultations(f.reader, { patientId: f.activePatient });
      expect(page.entries.map((e) => e.id)).toEqual(await expectedOrder(tx, f.activePatient));
      const tied = page.entries.filter((e) => e.attendedAt.getTime() === same.getTime()).map((e) => e.id);
      expect(tied).toHaveLength(4);
      expect(tied).toEqual([...tied].sort().reverse());
    });
  });

  it.each([1, 2, 3, 5])("walks every page of size %i with no duplicates or gaps, ties crossing page boundaries", async (limit) => {
    await withRollback(async (tx, f) => {
      // 11 active rows: a block of 5 sharing attendedAt, plus deactivated and other-patient noise.
      for (let i = 0; i < 5; i++) await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-15") });
      for (const d of ["2026-01-01", "2026-01-20", "2026-03-01", "2026-03-02", "2026-04-10", "2026-05-05"]) {
        await addConsultation(tx, f, {
          patientId: f.activePatient,
          attendedAt: day(d),
          status: d < "2026-03-01" ? ConsultationStatus.DRAFT : ConsultationStatus.CLOSED,
        });
      }
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-15"), deleted: true });
      await addConsultation(tx, f, { patientId: f.otherPatient, attendedAt: day("2026-02-15") });

      const expected = await expectedOrder(tx, f.activePatient);
      expect(expected).toHaveLength(11);
      const { ids, pages } = await walk(f.reader, { patientId: f.activePatient, limit });
      expect(ids).toEqual(expected);
      expect(new Set(ids).size).toBe(ids.length);
      expect(pages).toBe(Math.ceil(11 / limit));
    });
  });

  it("paginates within a status filter", async () => {
    await withRollback(async (tx, f) => {
      for (let i = 0; i < 4; i++) await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01") });
      for (let i = 0; i < 3; i++) {
        await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01"), status: ConsultationStatus.CLOSED });
      }
      const { ids } = await walk(f.reader, { patientId: f.activePatient, status: ConsultationStatus.DRAFT, limit: 3 });
      expect(ids).toEqual(await expectedOrder(tx, f.activePatient, ConsultationStatus.DRAFT));
      expect(ids).toHaveLength(4);
    });
  });

  it(`defaults to ${CONSULTATION_PAGE_SIZE.default} rows per page`, async () => {
    await withRollback(async (tx, f) => {
      await tx.consultation.createMany({
        data: Array.from({ length: CONSULTATION_PAGE_SIZE.default + 1 }, (_, i) => ({
          patientId: f.activePatient,
          veterinarianId: f.vet.id,
          createdById: f.vet.id,
          updatedById: f.vet.id,
          attendedAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
          chiefComplaint: RUN_TAG,
        })),
      });
      const first = await listPatientConsultations(f.reader, { patientId: f.activePatient });
      expect(first.entries).toHaveLength(CONSULTATION_PAGE_SIZE.default);
      expect(first.nextCursor).not.toBeNull();
      const second = await listPatientConsultations(f.reader, { patientId: f.activePatient, cursor: first.nextCursor });
      expect(second.entries).toHaveLength(1);
      expect(second.nextCursor).toBeNull();
    });
  });

  it("rejects a cursor from another patient, another filter, or a malformed one", async () => {
    await withRollback(async (tx, f) => {
      for (let i = 0; i < 3; i++) {
        await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day(`2026-01-0${i + 1}`) });
        await addConsultation(tx, f, { patientId: f.otherPatient, attendedAt: day(`2026-01-0${i + 1}`) });
      }
      const fromOther = (await listPatientConsultations(f.reader, { patientId: f.otherPatient, limit: 1 })).nextCursor!;
      const fromDraftFilter = (await listPatientConsultations(f.reader, { patientId: f.activePatient, status: ConsultationStatus.DRAFT, limit: 1 })).nextCursor!;
      const forged = encodeConsultationCursor({ attendedAt: day("2026-01-02"), id: randomUUID() }, { patientId: f.otherPatient, status: null });

      for (const input of [
        { patientId: f.activePatient, cursor: fromOther },
        { patientId: f.activePatient, cursor: fromDraftFilter },
        { patientId: f.activePatient, cursor: fromDraftFilter, status: ConsultationStatus.CLOSED },
        { patientId: f.activePatient, cursor: forged },
        { patientId: f.activePatient, cursor: "no-es-un-cursor" },
      ]) {
        await expect(listPatientConsultations(f.reader, input)).rejects.toBeInstanceOf(ConsultationValidationError);
      }
    });
  });

  it("returns summaries without long clinical fields, with short previews", async () => {
    await withRollback(async (tx, f) => {
      const longDiagnosis = "Diagnóstico diferencial extenso. ".repeat(40);
      await addConsultation(tx, f, {
        patientId: f.activePatient,
        attendedAt: day("2026-01-10"),
        status: ConsultationStatus.CLOSED,
        diagnosis: longDiagnosis,
      });
      const [entry] = (await listPatientConsultations(f.reader, { patientId: f.activePatient })).entries;

      expect(Object.keys(entry).sort()).toEqual(
        ["attendedAt", "chiefComplaintPreview", "closedAt", "diagnosisPreview", "id", "status", "veterinarian", "version"].sort(),
      );
      expect(entry.veterinarian).toEqual(f.vet);
      expect(entry.diagnosisPreview!.endsWith("…")).toBe(true);
      expect(Array.from(entry.diagnosisPreview!)).toHaveLength(CONSULTATION_PREVIEW_LENGTH + 1);
      const serialized = JSON.stringify(entry);
      expect(serialized).not.toContain("Anamnesis extensa");
      expect(serialized).not.toContain("piel");
      expect(serialized).not.toContain("4.2");
    });
  });
});

describe("listClosedConsultationDetails (veterinaria_test, printed expediente)", () => {
  it("returns full CLOSED consultations newest first, without drafts or deactivated rows, capped", async () => {
    await withRollback(async (tx, f) => {
      const CLOSED = ConsultationStatus.CLOSED;
      const newest = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-03-01"), status: CLOSED });
      const middle = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-01"), status: CLOSED });
      const draft = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-02-15") });
      const oldest = await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-01-01"), status: CLOSED });
      await addConsultation(tx, f, { patientId: f.activePatient, attendedAt: day("2026-04-01"), status: CLOSED, deleted: true });
      await addConsultation(tx, f, { patientId: f.otherPatient, attendedAt: day("2026-05-01"), status: CLOSED });

      const all = await listClosedConsultationDetails(f.reader, f.activePatient, { limit: 10 });
      expect(all.consultations.map((c) => c.id)).toEqual([newest, middle, oldest]);
      expect(all.consultations.map((c) => c.id)).not.toContain(draft);
      expect(all.capped).toBe(false);
      // Full detail rows (SOAP included), not history previews.
      expect(all.consultations[0]).toHaveProperty("subjective");

      const capped = await listClosedConsultationDetails(f.reader, f.activePatient, { limit: 2 });
      expect(capped.consultations.map((c) => c.id)).toEqual([newest, middle]);
      expect(capped.capped).toBe(true);
    });
  });

  it("needs consultations:read and an existing patient", async () => {
    await withRollback(async (_tx, f) => {
      const patientsOnly = sessionUser(f.vet.id, f.vet.name, ["patients:read"]);
      await expect(listClosedConsultationDetails(patientsOnly, f.activePatient, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(listClosedConsultationDetails(f.reader, randomUUID(), { limit: 10 })).rejects.toBeInstanceOf(ConsultationPatientNotFoundError);
    });
  });
});

describe("isolation", () => {
  it("left no rows behind in veterinaria_test", async () => {
    expect(await prisma.consultation.count({ where: { chiefComplaint: { startsWith: RUN_TAG } } })).toBe(0);
  });
});
