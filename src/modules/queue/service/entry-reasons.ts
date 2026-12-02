import 'server-only'

import { VisitReason } from '@/generated/prisma/enums'
import type { AuditContext, AuditTx } from '@/lib/audit/types'

import { queueEntryAudit } from '../repository/queue-audit'

// Kept apart from queue.service so the consultations module can use it without importing the
// queue service (which itself calls into consultations when a visit starts and finishes).

/** «Emergencia» also records the EMERGENCY motivo (PO round 3), kept in sync with the flag. */
export function withEmergencyReason(reasons: VisitReason[], isEmergency: boolean): VisitReason[] {
  const others = reasons.filter((reason) => reason !== VisitReason.EMERGENCY)
  return isEmergency ? [VisitReason.EMERGENCY, ...others] : others
}

/**
 * Changes the motivos of a queue entry (edited from its consultation). The
 * EMERGENCY motivo stays in sync with the entry's emergency flag, which only
 * the queue changes (it decides the order). Audited on the entry: `reasons`,
 * before -> after.
 */
export async function setEntryReasons(tx: AuditTx, ctx: AuditContext, entryId: string, reasons: VisitReason[]) {
  const entry = await tx.queueEntry.findUniqueOrThrow({ where: { id: entryId }, select: { isEmergency: true } })
  const unique = [...new Set(reasons)]
  return queueEntryAudit.update(tx, ctx, entryId, { reasons: withEmergencyReason(unique, entry.isEmergency) })
}
