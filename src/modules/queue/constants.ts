import { QueueStatus } from '@/generated/prisma/enums'

const { WAITING, CALLED, IN_CONSULTATION, DONE, NO_SHOW, CANCELLED } = QueueStatus

/**
 * Allowed status changes. WAITING from CALLED/IN_CONSULTATION = «Devolver a la cola»;
 * IN_CONSULTATION from DONE = «Reabrir atención» (same day only, enforced by the service).
 */
export const QUEUE_TRANSITIONS = {
  [WAITING]: [CALLED, IN_CONSULTATION, NO_SHOW, CANCELLED],
  [CALLED]: [WAITING, IN_CONSULTATION, NO_SHOW, CANCELLED],
  [IN_CONSULTATION]: [DONE, WAITING],
  [DONE]: [IN_CONSULTATION],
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

/*
 * Request constants. Kept here, free of zod, so client components can import them without
 * pulling the validation library into their bundle (`schema/queue.schema.ts` re-exports them).
 */

/** `POST /api/queue/entries/:id/:action` */
export const QUEUE_ACTION = {
  CALL: 'call',
  /** «Devolver a la cola» after a call: CALLED → WAITING, same place. */
  RETURN: 'return',
  START: 'start',
  /** Undo a mis-tapped «Iniciar atención»: IN_CONSULTATION → WAITING, its visit cancelled. */
  RELEASE: 'release',
  FINISH: 'finish',
  /** «Tomar la consulta»: another vet becomes the one attending (IN_CONSULTATION stays). */
  TAKE_OVER: 'take-over',
  /** «Reabrir atención»: DONE → IN_CONSULTATION the same day, its visit back in progress. */
  REOPEN: 'reopen',
  NO_SHOW: 'no-show',
  REINSTATE: 'reinstate',
  CANCEL: 'cancel',
  RESTORE: 'restore',
} as const

export type QueueAction = (typeof QUEUE_ACTION)[keyof typeof QUEUE_ACTION]

export const MOVE_DIRECTION = {
  UP: 'up',
  DOWN: 'down',
  TOP: 'top',
} as const

export type MoveDirection = (typeof MOVE_DIRECTION)[keyof typeof MOVE_DIRECTION]
