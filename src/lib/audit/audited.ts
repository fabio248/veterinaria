import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { clientIp, userAgent } from "@/lib/request";
import { diff } from "./diff";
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
} from "./types";

/** Minimal delegate surface the helpers need; Prisma's generics don't unify across models. */
type ModelDelegate = {
  findUniqueOrThrow(args: { where: { id: string } }): Promise<Record<string, unknown>>;
  create(args: { data: Record<string, unknown> }): Promise<Record<string, unknown>>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<Record<string, unknown>>;
};

type ModelConfig = {
  delegate: (tx: Prisma.TransactionClient) => ModelDelegate;
  /** Fields written to deactivate / reactivate (we never hard-delete). */
  deactivated: (ctx: AuditContext) => Record<string, unknown>;
  reactivated: (ctx: AuditContext) => Record<string, unknown>;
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
  },
  Visit: {
    delegate: (tx) => tx.visit as unknown as ModelDelegate,
    // A visit put back in the queue is cancelled; «Iniciar atención» reopens the same row.
    deactivated: () => ({ status: "CANCELLED" }),
    reactivated: () => ({ status: "IN_PROGRESS" }),
  },
};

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
  const created = await MODEL_CONFIG[model].delegate(tx).create({
    data: { ...data, createdById: ctx.actor.id, updatedById: ctx.actor.id },
  });
  await insertAuditRow(tx, ctx, "CREATE", model, String(created.id), diff({}, created));
  return created as AuditedRecord<M>;
}

/** Updates a record and logs the changed fields. No row is logged if nothing changed. */
export async function auditedUpdate<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  data: AuditedUpdateData<M>,
  options: AuditedUpdateOptions = {},
): Promise<AuditedRecord<M>> {
  const delegate = MODEL_CONFIG[model].delegate(tx);
  const before = await delegate.findUniqueOrThrow({ where: { id } });
  const after = await delegate.update({
    where: { id },
    data: { ...data, updatedById: ctx.actor.id },
  });
  const changes = diff(before, after, options.diff);
  if (Object.keys(changes).length > 0) {
    await insertAuditRow(tx, ctx, options.action ?? "UPDATE", model, id, changes);
  }
  return after as AuditedRecord<M>;
}

async function setActive<M extends AuditedModel>(
  tx: AuditTx,
  ctx: AuditContext,
  model: M,
  id: string,
  action: Extract<AuditAction, "DEACTIVATE" | "REACTIVATE">,
): Promise<AuditedRecord<M>> {
  const config = MODEL_CONFIG[model];
  const delegate = config.delegate(tx);
  const before = await delegate.findUniqueOrThrow({ where: { id } });
  const after = await delegate.update({
    where: { id },
    data: {
      ...(action === "DEACTIVATE" ? config.deactivated(ctx) : config.reactivated(ctx)),
      updatedById: ctx.actor.id,
    },
  });
  await insertAuditRow(tx, ctx, action, model, id, diff(before, after));
  return after as AuditedRecord<M>;
}

export function auditedDeactivate<M extends AuditedModel>(tx: AuditTx, ctx: AuditContext, model: M, id: string) {
  return setActive(tx, ctx, model, id, "DEACTIVATE");
}

export function auditedReactivate<M extends AuditedModel>(tx: AuditTx, ctx: AuditContext, model: M, id: string) {
  return setActive(tx, ctx, model, id, "REACTIVATE");
}

/**
 * Logs an event whose write isn't a plain model update, e.g. PASSWORD_RESET
 * (the hash lives in another table and must never be logged).
 */
export async function auditEvent(tx: AuditTx, ctx: AuditContext, event: AuditEvent): Promise<void> {
  await insertAuditRow(tx, ctx, event.action, event.entityType, event.entityId, event.changes ?? {});
}
