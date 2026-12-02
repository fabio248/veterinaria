import { QueueStatus } from '@/generated/prisma/enums'

const { WAITING, CALLED, IN_CONSULTATION, DONE, NO_SHOW, CANCELLED } = QueueStatus

/** Allowed status changes. WAITING from CALLED/IN_CONSULTATION = «Devolver a la cola». */
export const QUEUE_TRANSITIONS = {
  [WAITING]: [CALLED, IN_CONSULTATION, NO_SHOW, CANCELLED],
  [CALLED]: [WAITING, IN_CONSULTATION, NO_SHOW, CANCELLED],
  [IN_CONSULTATION]: [DONE, WAITING],
  [DONE]: [],
  [NO_SHOW]: [WAITING],
  [CANCELLED]: [WAITING],
} as const satisfies Record<QueueStatus, readonly QueueStatus[]>

/** Statuses that count as «ya está en la cola» for the duplicate warning. */
export const ACTIVE_STATUSES: readonly QueueStatus[] = [WAITING, CALLED, IN_CONSULTATION]

/** Statuses shown in the waiting list, in display order. */
export const WAITING_LIST_STATUSES: readonly QueueStatus[] = [WAITING, CALLED]

export function canTransition(from: QueueStatus, to: QueueStatus): boolean {
  return (QUEUE_TRANSITIONS[from] as readonly QueueStatus[]).includes(to)
}

/**
 * The turn the next arrival of the day gets: turns start at 1 and are never reused.
 * Mirrors the assignment in `enqueueInTransaction` (queue.service.ts); keep them in sync.
 */
export function nextTurnNumber(lastTurnNumber: number | null | undefined): number {
  return (lastTurnNumber ?? 0) + 1
}
