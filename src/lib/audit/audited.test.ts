/**
 * Unit tests for the audited helpers against an in-memory fake transaction.
 * No database: `@/lib/prisma` is mocked, so no client or connection is created.
 * The SQL-level guarantees (row lock, triggers) are covered by the clinical
 * integration tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/types";
import { REDACTED } from "./diff";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "./errors";
import type { AuditTx } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/headers", () => ({
  headers: async () => {
    throw new Error("outside a request");
  },
}));

const { auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate } = await import("./audited");

type Row = Record<string, unknown>;

const actor: SessionUser = {
  id: "actor-1",
  name: "Admin",
  email: "admin@test.invalid",
  active: true,
  role: { key: "admin", name: "Administrador" },
  permissions: [],
};
const ctx = { actor };

/** Applies Prisma-style update data (only `{ increment }` is supported). */
function apply(row: Row, data: Row): Row {
  const next = { ...row };
  for (const [key, value] of Object.entries(data)) {
    next[key] =
      value !== null && typeof value === "object" && "increment" in value
        ? (row[key] as number) + (value as { increment: number }).increment
        : value;
  }
  return next;
}

function fakeDelegate(table: Map<string, Row>) {
  return {
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
      const row = table.get(where.id);
      if (!row) throw new Error("P2025");
      return { ...row };
    }),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const row = { id: `new-${table.size + 1}`, ...data };
      table.set(String(row.id), row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Row }) => {
      const row = apply(table.get(where.id)!, data);
      table.set(where.id, row);
      return { ...row };
    }),
  };
}

function fakeTx() {
  const users = new Map<string, Row>();
  const consultations = new Map<string, Row>();
  const auditRows: Row[] = [];
  const tx = {
    user: fakeDelegate(users),
    consultation: fakeDelegate(consultations),
    auditLog: { create: vi.fn(async ({ data }: { data: Row }) => void auditRows.push(data)) },
    /** Stands in for SELECT "version", "deletedAt" … FOR UPDATE. */
    $queryRaw: vi.fn(async (_sql: TemplateStringsArray, id: string) => {
      const row = consultations.get(id);
      return row ? [{ version: row.version, deletedAt: row.deletedAt }] : [];
    }),
  };
  return { tx, asAuditTx: tx as unknown as AuditTx, users, consultations, auditRows };
}

let t: ReturnType<typeof fakeTx>;
beforeEach(() => {
  t = fakeTx();
});

describe("User (unversioned): behavior unchanged", () => {
  beforeEach(() => {
    t.users.set("u1", { id: "u1", name: "Ana", email: "ana@test.invalid", active: true, roleId: "r1" });
  });

  it("update: same write, no lock query, full values in the audit row", async () => {
    await auditedUpdate(t.asAuditTx, ctx, "User", "u1", { name: "Ana María" });
    expect(t.tx.$queryRaw).not.toHaveBeenCalled();
    expect(t.tx.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { name: "Ana María", updatedById: "actor-1" } });
    expect(t.auditRows).toEqual([
      expect.objectContaining({
        action: "UPDATE",
        entityType: "User",
        entityId: "u1",
        actorId: "actor-1",
        changes: { name: { from: "Ana", to: "Ana María" } },
      }),
    ]);
  });

  it("update: honors ROLE_CHANGE and caller diff options as before", async () => {
    await auditedUpdate(t.asAuditTx, ctx, "User", "u1", { roleId: "r2", name: "X" }, { action: "ROLE_CHANGE", diff: { omit: ["name"] } });
    expect(t.auditRows[0]).toMatchObject({ action: "ROLE_CHANGE", changes: { roleId: { from: "r1", to: "r2" } } });
  });

  it("update: logs nothing when nothing changed", async () => {
    await auditedUpdate(t.asAuditTx, ctx, "User", "u1", { name: "Ana" });
    expect(t.auditRows).toEqual([]);
  });

  it("create: logs every value, including id", async () => {
    const created = await auditedCreate(t.asAuditTx, ctx, "User", { name: "Beto", email: "b@test.invalid", roleId: "r1" });
    expect(t.tx.user.create).toHaveBeenCalledWith({
      data: { name: "Beto", email: "b@test.invalid", roleId: "r1", createdById: "actor-1", updatedById: "actor-1" },
    });
    expect(t.auditRows[0]).toMatchObject({
      action: "CREATE",
      changes: {
        id: { from: null, to: created.id },
        name: { from: null, to: "Beto" },
        email: { from: null, to: "b@test.invalid" },
      },
    });
  });

  it("deactivate / reactivate: same writes, no lock query, deactivating twice still allowed", async () => {
    await auditedDeactivate(t.asAuditTx, ctx, "User", "u1");
    await auditedDeactivate(t.asAuditTx, ctx, "User", "u1");
    await auditedReactivate(t.asAuditTx, ctx, "User", "u1");
    expect(t.tx.$queryRaw).not.toHaveBeenCalled();
    expect(t.tx.user.update).toHaveBeenNthCalledWith(1, { where: { id: "u1" }, data: { active: false, updatedById: "actor-1" } });
    expect(t.tx.user.update).toHaveBeenNthCalledWith(3, { where: { id: "u1" }, data: { active: true, updatedById: "actor-1" } });
    expect(t.auditRows.map((row) => row.action)).toEqual(["DEACTIVATE", "DEACTIVATE", "REACTIVATE"]);
    expect(t.auditRows[0].changes).toEqual({ active: { from: true, to: false } });
  });

  it("rejects expectedVersion instead of silently ignoring it", async () => {
    await expect(auditedUpdate(t.asAuditTx, ctx, "User", "u1", { name: "X" }, { expectedVersion: 1 })).rejects.toThrow(
      /not versioned/,
    );
    expect(t.tx.user.update).not.toHaveBeenCalled();
  });
});

describe("Consultation (versioned, redacted)", () => {
  const base = {
    id: "c1",
    status: "DRAFT",
    version: 1,
    deletedAt: null,
    patientId: "p1",
    veterinarianId: "v1",
    diagnosis: null,
    attendedAt: new Date("2026-01-10T15:00:00.000Z"),
  };
  beforeEach(() => {
    t.consultations.set("c1", { ...base });
  });

  it("create: redacts clinical values and people, omits id and version", async () => {
    await auditedCreate(t.asAuditTx, ctx, "Consultation", { patientId: "p2", veterinarianId: "v2", chiefComplaint: "Tos" });
    expect(t.auditRows[0].changes).toEqual({
      patientId: { from: null, to: REDACTED },
      veterinarianId: { from: null, to: REDACTED },
      chiefComplaint: { from: null, to: REDACTED },
    });
  });

  it("update: locks, bumps the version and logs redacted changes", async () => {
    const after = await auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "Otitis", veterinarianId: "v9" }, { expectedVersion: 1 });
    expect(t.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(t.tx.consultation.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { diagnosis: "Otitis", veterinarianId: "v9", version: { increment: 1 }, updatedById: "actor-1" },
    });
    expect(after.version).toBe(2);
    expect(t.auditRows[0].changes).toEqual({
      diagnosis: { from: null, to: REDACTED },
      veterinarianId: { from: REDACTED, to: REDACTED },
    });
  });

  it("update: keeps lifecycle values visible", async () => {
    const closedAt = new Date("2026-01-10T16:00:00.000Z");
    await auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { status: "CLOSED", closedAt }, { expectedVersion: 1 });
    expect(t.auditRows[0].changes).toEqual({
      status: { from: "DRAFT", to: "CLOSED" },
      closedAt: { from: null, to: closedAt.toISOString() },
    });
  });

  it("update: a caller can't widen the allow-list", async () => {
    await auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "Otitis" }, {
      expectedVersion: 1,
      diff: { keepValues: ["diagnosis"] },
    });
    expect(t.auditRows[0].changes).toEqual({ diagnosis: { from: null, to: REDACTED } });
  });

  it("update: requires expectedVersion", async () => {
    await expect(auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "X" })).rejects.toThrow(/pass expectedVersion/);
    expect(t.tx.consultation.update).not.toHaveBeenCalled();
  });

  it("update: rejects a non-integer expectedVersion", async () => {
    await expect(auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "X" }, { expectedVersion: 1.5 })).rejects.toThrow(
      TypeError,
    );
  });

  it("update: stale version -> StaleVersionError, nothing written or logged", async () => {
    t.consultations.set("c1", { ...base, version: 3 });
    const error = await auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "X" }, { expectedVersion: 2 }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(StaleVersionError);
    expect(error).toMatchObject({ expectedVersion: 2, currentVersion: 3 });
    expect(t.tx.consultation.update).not.toHaveBeenCalled();
    expect(t.auditRows).toEqual([]);
  });

  it("update: missing -> AuditedRecordNotFoundError", async () => {
    await expect(auditedUpdate(t.asAuditTx, ctx, "Consultation", "nope", { diagnosis: "X" }, { expectedVersion: 1 })).rejects.toBeInstanceOf(
      AuditedRecordNotFoundError,
    );
  });

  it("update: deactivated -> AuditedRecordDeactivatedError, even with the right version", async () => {
    t.consultations.set("c1", { ...base, deletedAt: new Date() });
    await expect(auditedUpdate(t.asAuditTx, ctx, "Consultation", "c1", { diagnosis: "X" }, { expectedVersion: 1 })).rejects.toBeInstanceOf(
      AuditedRecordDeactivatedError,
    );
    expect(t.tx.consultation.update).not.toHaveBeenCalled();
  });

  it("deactivate: bumps the version, logs deletedAt, refuses a second time", async () => {
    const after = await auditedDeactivate(t.asAuditTx, ctx, "Consultation", "c1");
    expect(after.version).toBe(2);
    expect(t.tx.consultation.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { deletedAt: expect.any(Date), version: { increment: 1 }, updatedById: "actor-1" },
    });
    expect(t.auditRows[0]).toMatchObject({ action: "DEACTIVATE", changes: { deletedAt: { from: null, to: expect.any(String) } } });
    await expect(auditedDeactivate(t.asAuditTx, ctx, "Consultation", "c1")).rejects.toBeInstanceOf(AuditedRecordDeactivatedError);
  });

  it("deactivate: honors an optional expectedVersion", async () => {
    await expect(auditedDeactivate(t.asAuditTx, ctx, "Consultation", "c1", { expectedVersion: 7 })).rejects.toBeInstanceOf(
      StaleVersionError,
    );
  });

  it("reactivate: allowed on a deactivated draft, bumps the version", async () => {
    t.consultations.set("c1", { ...base, deletedAt: new Date() });
    const after = await auditedReactivate(t.asAuditTx, ctx, "Consultation", "c1");
    expect(after).toMatchObject({ deletedAt: null, version: 2 });
  });
});
