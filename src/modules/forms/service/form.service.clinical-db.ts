/**
 * Integration tests of the forms service (builder: draft, save, publish,
 * discard) against the clinical test database, which the migrations seed with
 * version 1 of «Consulta» and «Datos del paciente».
 *
 * Run with `npm run test:clinical-db:isolated` (or the legacy
 * `npm run test:clinical-db`). Every test runs in a transaction that always
 * rolls back (src/test/prisma-test-transaction.ts).
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { FormScope } from "@/generated/prisma/enums";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { assertServerDatabase, assertTestDatabaseUrl } from "@/test/test-db-guard";
import type { TransactionOf } from "@/test/prisma-test-transaction";
import { FIELD_TYPE } from "../constants";
import type { FormDefinitionV1 } from "../definition/schema";
import { TEST_CONSULTATION_FORM } from "../test-fixtures";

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
const service = await import("./form.service");
const errors = await import("../errors");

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
  return { id, name: "Admin de prueba", email: `${id}@test.invalid`, active: true, role: { key: "test", name: "Prueba" }, permissions };
}

async function fixtures(tx: Tx) {
  const tag = randomUUID();
  const role = await tx.role.create({ data: { key: `test-${tag}`, name: "Rol de prueba" } });
  const user = await tx.user.create({ data: { name: "Admin de prueba", email: `admin-${tag}@test.invalid`, roleId: role.id } });
  const admin = sessionUser(user.id, ["forms:manage"]);
  // The tests edit a form with the kinds of questions the builder handles (test-fixtures.ts).
  const draft = await service.startDraft(admin, FormScope.CONSULTATION);
  const saved = await service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition: TEST_CONSULTATION_FORM });
  await service.publishDraft(admin, { versionId: draft.id, expectedVersion: saved.version });
  return {
    admin,
    vet: sessionUser(user.id, ["consultations:read", "consultations:write", "patients:read", "patients:write"]),
  };
}

function inRollback(fn: (tx: Tx, f: Awaited<ReturnType<typeof fixtures>>) => Promise<void>) {
  return router.withRollback(async (tx) => fn(tx, await fixtures(tx)));
}

/** The test consultation form with one more question and «% de deshidratación» retired. */
function edited(definition: FormDefinitionV1): FormDefinitionV1 {
  const [first, ...rest] = definition.sections;
  return {
    ...definition,
    sections: [
      {
        ...first,
        fields: [
          ...first.fields.filter((field) => field.key !== "deshidratacion"),
          { key: "pulso", type: FIELD_TYPE.NUMBER, label: "Pulso", required: true, unit: "lpm", integer: true },
        ],
      },
      ...rest,
    ],
  };
}

describe("forms service", () => {
  it("reads the seeded forms", async () => {
    await inRollback(async () => {
      const consultation = await service.getPublishedForm(FormScope.CONSULTATION);
      expect(consultation.number).toBeGreaterThanOrEqual(1);
      expect(consultation.definition.sections.map((section) => section.key)).toContain("examenes");
      const patient = await service.getPublishedForm(FormScope.PATIENT);
      expect(patient.definition.sections.flatMap((section) => section.fields.map((field) => field.key))).toContain("alergias");
    });
  });

  it("builder operations require forms:manage", async () => {
    await inRollback(async (_tx, { vet }) => {
      await expect(service.getBuilderState(vet, FormScope.CONSULTATION)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.startDraft(vet, FormScope.CONSULTATION)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("startDraft copies the published form and is idempotent", async () => {
    await inRollback(async (_tx, { admin }) => {
      const published = await service.getPublishedForm(FormScope.CONSULTATION);
      const draft = await service.startDraft(admin, FormScope.CONSULTATION);
      expect(draft.status).toBe("DRAFT");
      expect(draft.number).toBe(published.number + 1);
      expect(draft.definition).toEqual(published.definition);
      expect((await service.startDraft(admin, FormScope.CONSULTATION)).id).toBe(draft.id);
    });
  });

  it("save → publish: new current version, registry, readable PUBLISH row, immutable", async () => {
    await inRollback(async (tx, { admin }) => {
      const before = await service.getPublishedForm(FormScope.CONSULTATION);
      const draft = await service.startDraft(admin, FormScope.CONSULTATION);
      const saved = await service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition: edited(draft.definition) });
      expect(saved.version).toBe(draft.version + 1);

      // Draft edits are not logged one by one.
      expect(await tx.auditLog.count({ where: { entityId: draft.id, action: "UPDATE" } })).toBe(0);

      const { published, changes } = await service.publishDraft(admin, { versionId: draft.id, expectedVersion: saved.version });
      expect(published.status).toBe("PUBLISHED");
      expect(changes.map((change) => `${change.kind}:${change.key}`).sort()).toEqual(["added:pulso", "retired:deshidratacion"]);

      const row = await tx.auditLog.findFirstOrThrow({ where: { entityId: draft.id, action: "PUBLISH" } });
      expect(row.actorId).toBe(admin.id);
      const logged = row.changes as Record<string, { from: string | null; to: string | null }>;
      expect(logged["Pregunta «Pulso»"]).toEqual({ from: null, to: expect.stringContaining("obligatoria") });
      expect(logged["Pregunta «% de deshidratación»"]).toEqual({ from: expect.stringContaining("% de deshidratación"), to: null });

      expect(await tx.formFieldKey.findFirst({ where: { key: "pulso" } })).toMatchObject({ type: FIELD_TYPE.NUMBER });

      // The previous version is still readable as it was.
      const old = await service.getFormVersion(before.id);
      expect(old?.definition).toEqual(before.definition);

      const builder = await service.getBuilderState(admin, FormScope.CONSULTATION);
      expect(builder.published.id).toBe(published.id);
      expect(builder.draft).toBeNull();
      expect(builder.retired.map((retired) => retired.field.key)).toContain("deshidratacion");

      await expect(
        tx.$executeRaw`UPDATE "form_versions" SET "version" = "version" + 1 WHERE "id" = ${published.id}`,
      ).rejects.toThrow(/immutable/);
    });
  });

  it("rejects a stale save, an invalid definition and a type change of a published key", async () => {
    await inRollback(async (_tx, { admin }) => {
      const draft = await service.startDraft(admin, FormScope.CONSULTATION);
      await expect(service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version + 5, definition: draft.definition })).rejects.toBeInstanceOf(
        errors.FormStaleVersionError,
      );

      const invalid = structuredClone(draft.definition);
      invalid.sections[0].fields[0].label = "";
      await expect(service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition: invalid })).rejects.toBeInstanceOf(
        errors.FormValidationError,
      );

      const retyped = structuredClone(draft.definition);
      const mucosas = retyped.sections[0].fields[0];
      retyped.sections[0].fields[0] = { key: mucosas.key, type: FIELD_TYPE.SHORT_TEXT, label: mucosas.label, required: false };
      const conflict = await service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version, definition: retyped }).catch((error: unknown) => error);
      expect(conflict).toBeInstanceOf(errors.FormTypeConflictError);
      expect((conflict as InstanceType<typeof errors.FormTypeConflictError>).keys).toEqual(["coloracion_mucosas"]);
    });
  });

  it("publishing without changes is refused; discarding keeps the published form", async () => {
    await inRollback(async (tx, { admin }) => {
      const published = await service.getPublishedForm(FormScope.PATIENT);
      const draft = await service.startDraft(admin, FormScope.PATIENT);
      await expect(service.publishDraft(admin, { versionId: draft.id, expectedVersion: draft.version })).rejects.toBeInstanceOf(
        errors.FormNothingToPublishError,
      );
      await service.discardDraft(admin, { versionId: draft.id, expectedVersion: draft.version });
      expect(await tx.auditLog.count({ where: { entityId: draft.id, action: "DEACTIVATE" } })).toBe(1);
      await expect(service.saveDraft(admin, { versionId: draft.id, expectedVersion: draft.version + 1, definition: draft.definition })).rejects.toBeInstanceOf(
        errors.FormNotADraftError,
      );
      expect((await service.getBuilderState(admin, FormScope.PATIENT)).published.id).toBe(published.id);
      // A new draft can be opened after discarding.
      expect((await service.startDraft(admin, FormScope.PATIENT)).id).not.toBe(draft.id);
    });
  });
});
