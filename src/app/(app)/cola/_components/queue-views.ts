import { QueueStatus } from '@/generated/prisma/enums'
import { QUEUE_VIEW, type QueueView } from '@/i18n/es/queue'
import type { QueueEntryView, QueueSnapshot } from '@/modules/queue/schema/queue.schema'

/** The three count tabs, in order. */
export const PRIMARY_VIEWS = [QUEUE_VIEW.WAITING, QUEUE_VIEW.IN_CONSULTATION, QUEUE_VIEW.DONE] as const

/** Less frequent views, offered as links under the tabs («Además: …»). */
export const SECONDARY_VIEWS = [QUEUE_VIEW.NO_SHOW, QUEUE_VIEW.CANCELLED] as const

export const ALL_VIEWS: readonly QueueView[] = Object.values(QUEUE_VIEW)

/** The entries a view lists, in the order the server sent them. */
export function entriesFor(snapshot: QueueSnapshot, view: QueueView): QueueEntryView[] {
  switch (view) {
    case QUEUE_VIEW.WAITING:
      return snapshot.waiting
    case QUEUE_VIEW.IN_CONSULTATION:
      return [...snapshot.openFromPreviousDays, ...snapshot.inConsultation]
    case QUEUE_VIEW.NO_SHOW:
      return snapshot.noShow
    case QUEUE_VIEW.DONE:
      return snapshot.done
    case QUEUE_VIEW.CANCELLED:
      return snapshot.cancelled
  }
}

export function allEntries(snapshot: QueueSnapshot): QueueEntryView[] {
  return [
    ...snapshot.waiting,
    ...snapshot.inConsultation,
    ...snapshot.noShow,
    ...snapshot.done,
    ...snapshot.cancelled,
    ...snapshot.openFromPreviousDays,
  ]
}

/**
 * Who «Llamar siguiente» calls: the first WAITING entry of the waiting list, skipping entries
 * already CALLED. `snapshot.waiting` arrives in the server's order (emergencies first, then the
 * manual sort key, then the turn: `findDayEntries` in queue.repository.ts), and `callNext` in
 * queue.service.ts picks its head with this same rule, so the label names the entry the server
 * will call (or it answers 409 with the new head).
 */
export function nextToCall(waiting: readonly QueueEntryView[]): QueueEntryView | null {
  return waiting.find((entry) => entry.status === QueueStatus.WAITING) ?? null
}
