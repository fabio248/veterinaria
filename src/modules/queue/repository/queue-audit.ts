import 'server-only'

import type { Prisma, QueueEntry } from '@/generated/prisma/client'
import type { QueueStatus } from '@/generated/prisma/enums'
import { auditEvent } from '@/lib/audit/audited'
import { diff } from '@/lib/audit/diff'
import type { AuditContext, AuditTx } from '@/lib/audit/types'

const ENTITY = 'QueueEntry'
/** Bookkeeping, not history: the idempotency key says nothing to a reader of the bitácora. */
const DIFF_OPTIONS = { omit: ['clientRequestId'] }

type CreateData = Omit<Prisma.QueueEntryUncheckedCreateInput, 'id' | 'createdById' | 'updatedById' | 'updatedAt'>
type UpdateData = Omit<Prisma.QueueEntryUncheckedUpdateManyInput, 'id' | 'createdById' | 'updatedById' | 'updatedAt'>

async function logChange(tx: AuditTx, ctx: AuditContext, before: QueueEntry, after: QueueEntry) {
  const changes = diff(before, after, DIFF_OPTIONS)
  if (Object.keys(changes).length > 0) {
    await auditEvent(tx, ctx, { action: 'UPDATE', entityType: ENTITY, entityId: after.id, changes })
  }
}

/**
 * Audited writes for queue entries. Not an `AuditedModel`: status changes are
 * compare-and-swaps (`updateMany` with the expected status), which the generic
 * `auditedUpdate` can't express. Each write still logs its diff in the same
 * transaction (docs/audit.md).
 */
export const queueEntryAudit = {
  async create(tx: AuditTx, ctx: AuditContext, data: CreateData) {
    const created = await tx.queueEntry.create({
      data: { ...data, createdById: ctx.actor.id, updatedById: ctx.actor.id },
    })
    await auditEvent(tx, ctx, {
      action: 'CREATE',
      entityType: ENTITY,
      entityId: created.id,
      changes: diff({}, created, DIFF_OPTIONS),
    })
    return created
  },

  async update(tx: AuditTx, ctx: AuditContext, id: string, data: UpdateData) {
    // Row lock first, so the logged `before` is what this write replaces.
    await tx.$executeRaw`SELECT 1 FROM queue_entries WHERE id = ${id} FOR UPDATE`
    const before = await tx.queueEntry.findUniqueOrThrow({ where: { id } })
    const after = await tx.queueEntry.update({ where: { id }, data: { ...data, updatedById: ctx.actor.id } })
    await logChange(tx, ctx, before, after)
    return after
  },

  /**
   * Compare-and-swap: only moves the entry if it is still in one of `from` (and matches
   * `guard`, checked on the locked row). Returns rows changed.
   */
  async transition(
    tx: AuditTx,
    ctx: AuditContext,
    id: string,
    from: readonly QueueStatus[],
    data: UpdateData,
    guard: Prisma.QueueEntryWhereInput = {},
  ) {
    // Row lock first, so `before` is what the swap actually replaces.
    await tx.$executeRaw`SELECT 1 FROM queue_entries WHERE id = ${id} FOR UPDATE`
    const before = await tx.queueEntry.findUnique({ where: { id } })
    if (!before) return 0
    const result = await tx.queueEntry.updateMany({
      where: { ...guard, id, status: { in: [...from] } },
      data: { ...data, updatedById: ctx.actor.id },
    })
    if (result.count === 1) {
      await logChange(tx, ctx, before, await tx.queueEntry.findUniqueOrThrow({ where: { id } }))
    }
    return result.count
  },
}
