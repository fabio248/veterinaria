import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { clientIp, userAgent } from "@/lib/request";
import { diff } from "./diff";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "./errors";
import type {
  AuditAction,
  AuditChanges,
  AuditContext,
  AuditedCreateData,
  AuditedModel,
  AuditedRecord,
  AuditedUpdateData,
  AuditedUpdateOptions,
  AuditEvent,
  AuditTx,
  DiffOptions,
} from "./types";

/** Minimal delegate surface the helpers need; Prisma's generics don't unify across models. */
type ModelDelegate = {
  findUniqueOrThrow(args: { where: { id: string } }): Promise<Record<string, unknown>>;
  create(args: { data: Record<string, unknown> }): Promise<Record<string, unknown>>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<Record<string, unknown>>;
};

/** The current lock state of a versioned row, or null if it doesn't exist. */
type LockedRow = { version: number; deactivated: boolean } | null;

type ModelConfig = {
  delegate: (tx: Prisma.TransactionClient) => ModelDelegate;
  /** Fields written to deactivate / reactivate (we never hard-delete). */
  deactivated: (ctx: AuditContext) => Record<string, unknown>;
  reactivated: (ctx: AuditContext) => Record<string, unknown>;
  /**
   * Sensitive models: only these fields keep their values in the audit log;
   * the rest are redacted (DiffOptions.keepValues). Unset = keep all values.
   */
  auditKeepValues?: readonly string[];
  /** Fields never written to `changes` for this model. */
  auditOmit?: readonly string[];
  /** JSON object fields logged per key (`field.key`), see DiffOptions.expand. */
  auditExpand?: readonly string[];
  /**
   * Optimistic concurrency. `lock` runs SELECT … FOR UPDATE on the row, so
   * the check and the write are atomic within the transaction.
   */
  versioned?: { lock: (tx: Prisma.TransactionClient, id: string) => Promise<LockedRow> };
};

const MODEL_CONFIG: Record<AuditedModel, ModelConfig> = {
  User: {
    delegate: (tx) => tx.user as unknown as ModelDelegate,
    deactivated: () => ({ active: false }),
    reactivated: () => ({ active: true }),
  },
  Person: {
    delegate: (tx) => tx.person as unknown as ModelDelegate,
    deactivated: () => ({ deletedAt: new Date() }),
    reactivated: () => ({ deletedAt: null }),
  },
  Patient: {
    delegate: (tx) => tx.patient as unknown as ModelDelegate,
    // deletedById: only whoever deleted a patient may undo it.
    deactivated: (ctx) => ({ deletedAt: new Date(), deletedById: ctx.actor.id }),
    reactivated: () => ({ deletedAt: null, deletedById: null }),
    // «Datos del paciente» (configurable fields): one bitácora entry per field, before -> after.
    auditExpand: ["fieldValues"],
  },
  Visit: {
    delegate: (tx) => tx.visit as unknown as ModelDelegate,
    // A visit put back in the queue is cancelled; «Iniciar atención» reopens the same row.
    deactivated: () => ({ status: "CANCELLED" }),
    reactivated: () => ({ status: "IN_PROGRESS" }),
  },
  Consultation: {
    delegate: (tx) => tx.consultation as unknown as ModelDelegate,
    deactivated: () => ({ deletedAt: new Date() }),
    reactivated: () => ({ deletedAt: null }),
    // Clinical content (SOAP text, vitals, JSON sections) and the people
    // involved (patientId, veterinarianId) are never copied to the bitácora:
    // only which fields changed. The row is identified by the audit metadata
    // (entityType + entityId, actorId, createdAt, ip, userAgent), so `id` is
    // omitted; patient and veterinarian are reachable through the record.
    // Only lifecycle fields keep their values.
    // Exception (Gustavo, round 3): the configurable fields of the dynamic
    // expediente keep their values, one entry per field (`fieldValues.<key>`,
    // before -> after), for a real trail. Readable only with audit:read.
    // SOAP, vitals and the JSON sections stay redacted.
    auditKeepValues: ["status", "attendedAt", "closedAt", "deletedAt", "clinicalDataVersion", "formVersionId", "visitId", "fieldValues.*"],
    auditExpand: ["fieldValues"],
    auditOmit: ["id", "version"],
    versioned: {
      async lock(tx, id) {
        const rows = await tx.$queryRaw<{ version: number; deletedAt: Date | null }[]>`
          SELECT "version", "deletedAt" FROM "consultations" WHERE "id" = ${id} FOR UPDATE`;
        const row = rows[0];
        return row ? { version: row.version, deactivated: row.deletedAt !== null } : null;
      },
    },
  },
  FormDefinition: {
    delegate: (tx) => tx.formDefinition as unknown as ModelDelegate,
    // A scope always has its form; fields are retired one by one instead.
    deactivated: () => {
      throw new Error("FormDefinition can't be deactivated.");
    },
    reactivated: () => {
      throw new Error("FormDefinition can't be reactivated.");
    },
  },
  FormVersion: {
    delegate: (tx) => tx.formVersion as unknown as ModelDelegate,
    // Only drafts are deactivated (discarded); published versions are immutable (DB trigger).
    deactivated: () => ({ deletedAt: new Date() }),
    reactivated: () => {
      throw new Error("A discarded form draft can't be reactivated; start a new draft.");
    },
    // The definition JSON is summarized by the forms service (PUBLISH lists the changed questions).
    auditOmit: ["version", "definition"],
    versioned: {
      async lock(tx, id) {
        const rows = await tx.$queryRaw<{ version: number; deletedAt: Date | null }[]>`
          SELECT "version", "deletedAt" FROM "form_versions" WHERE "id" = ${id} FOR UPDATE`;
        const row = rows[0];
        return row ? { version: row.version, deactivated: row.deletedAt !== null } : null;
      },
    },
  },
};

function diffOptions(config: ModelConfig, extra: DiffOptions = {}): DiffOptions {
  return {
    omit: [...(config.auditOmit ?? []), ...(extra.omit ?? [])],
    expand: [...(config.auditExpand ?? []), ...(extra.expand ?? [])],
    // A model's allow-list can't be widened by the caller.
    keepValues: config.auditKeepValues ?? extra.keepValues,
  };
}

/**
 * Locks a versioned row and checks it before a write. Returns the data that
 * bumps its version, or `{}` for models that aren't versioned.
 */
async function lockVersion(
  tx: AuditTx,
  model: AuditedModel,
  id: string,
  { expectedVersion, requireExpected, rejectDeactivated }: {
    expectedVersion: number | undefined;
    requireExpected: boolean;
    rejectDeactivated: boolean;
  },
): Promise<Record<string, unknown>> {
  const { versioned } = MODEL_CONFIG[model];
  if (!versioned) {
    if (expectedVersion !== undefined) throw new Error(`${model} is not versioned; expectedVersion isn't supported.`);
    return {};
  }
  if (expectedVersion === undefined && requireExpected) {
    throw new Error(`${model} is versioned; pass expectedVersion.`);
  }
  if (expectedVersion !== undefined && !Number.isInteger(expectedVersion)) {
    throw new TypeError(`expectedVersion must be an integer, got ${expectedVersion}.`);
  }

  const row = await versioned.lock(tx, id);
  if (!row) throw new AuditedRecordNotFoundError(model, id);
  if (rejectDeactivated && row.deactivated) throw new AuditedRecordDeactivatedError(model, id);
  if (expectedVersion !== undefined && row.version !== expectedVersion) {
    throw new StaleVersionError(model, id, expectedVersion, row.version);
  }
  return { version: { increment: 1 } };
}

/**
 * Opens a transaction for audited writes. Everything inside `fn` (the writes
 * and their audit rows) commits together or not at all.
 */
export function runAudited<T>(fn: (tx: AuditTx) => Promise<T>): Promise<T> {
  return prisma.$transaction((tx) => fn(tx as AuditTx));
}

async function requestMetadata(ctx: AuditContext) {
  if (ctx.ip !== undefined || ctx.userAgent !== undefined) {
    return { ip: ctx.ip ?? null, userAgent: ctx.userAgent ?? null };
  }
  try {
    const requestHeaders = await headers();
    return { ip: clientIp(requestHeaders), userAgent: userAgent(requestHeaders) };
  } catch {
    // Outside a request (scripts, tests): no metadata.
    return { ip: null, userAgent: null };
  }
}

async function insertAuditRow(
  tx: AuditTx,
  ctx: AuditContext,
  action: AuditAction,
  entityType: string,
  entityId: string,
  changes: AuditChanges,
) {
  await tx.auditLog.create({
    data: {
      action,
      entityType,
      entityId,
      changes: changes as Prisma.InputJsonValue,
      actorId: ctx.actor.id,
      ...(await requestMetadata(ctx)),
    },
  });
}

export async function auditedCreate<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  data: AuditedCreateData<M>,
): Promise<AuditedRecord<M>> {
  const config = MODEL_CONFIG[model];
  const created = await config.delegate(tx).create({
    data: { ...data, createdById: ctx.actor.id, updatedById: ctx.actor.id },
  });
  await insertAuditRow(tx, ctx, "CREATE", model, String(created.id), diff({}, created, diffOptions(config)));
  return created as AuditedRecord<M>;
}

/**
 * Updates a record and logs the changed fields. No row is logged if nothing changed.
 * Versioned models require `options.expectedVersion` (see AuditedUpdateOptions).
 */
export async function auditedUpdate<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  data: AuditedUpdateData<M>,
  options: AuditedUpdateOptions = {},
): Promise<AuditedRecord<M>> {
  const config = MODEL_CONFIG[model];
  const delegate = config.delegate(tx);
  const versionBump = await lockVersion(tx, model, id, {
    expectedVersion: options.expectedVersion,
    requireExpected: true,
    rejectDeactivated: true,
  });
  const before = await delegate.findUniqueOrThrow({ where: { id } });
  const after = await delegate.update({
    where: { id },
    data: { ...data, ...versionBump, updatedById: ctx.actor.id },
  });
  const changes = diff(before, after, diffOptions(config, options.diff));
  if (Object.keys(changes).length > 0) {
    await insertAuditRow(tx, ctx, options.action ?? "UPDATE", model, id, options.changes ?? changes);
  }
  return after as AuditedRecord<M>;
}

/** Optional optimistic check for deactivate / reactivate on versioned models. */
export type AuditedActiveOptions = { expectedVersion?: number };

async function setActive<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  action: Extract<AuditAction, "DEACTIVATE" | "REACTIVATE">,
  options: AuditedActiveOptions,
): Promise<AuditedRecord<M>> {
  const config = MODEL_CONFIG[model];
  const delegate = config.delegate(tx);
  const versionBump = await lockVersion(tx, model, id, {
    expectedVersion: options.expectedVersion,
    requireExpected: false,
    rejectDeactivated: action === "DEACTIVATE",
  });
  const before = await delegate.findUniqueOrThrow({ where: { id } });
  const after = await delegate.update({
    where: { id },
    data: {
      ...(action === "DEACTIVATE" ? config.deactivated(ctx) : config.reactivated(ctx)),
      ...versionBump,
      updatedById: ctx.actor.id,
    },
  });
  await insertAuditRow(tx, ctx, action, model, id, diff(before, after, diffOptions(config)));
  return after as AuditedRecord<M>;
}

export function auditedDeactivate<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  options: AuditedActiveOptions = {},
) {
  return setActive(tx, ctx, model, id, "DEACTIVATE", options);
}

export function auditedReactivate<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  options: AuditedActiveOptions = {},
) {
  return setActive(tx, ctx, model, id, "REACTIVATE", options);
}

/**
 * Logs an event whose write isn't a plain model update, e.g. PASSWORD_RESET
 * (the hash lives in another table and must never be logged).
 */
export async function auditEvent(tx: AuditTx, ctx: AuditContext, event: AuditEvent): Promise<void> {
  await insertAuditRow(tx, ctx, event.action, event.entityType, event.entityId, event.changes ?? {});
}
