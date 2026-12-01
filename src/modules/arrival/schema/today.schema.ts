import type { QueueStatus } from '@/generated/prisma/enums'

/**
 * The «today» dashboard on /llegada (search box empty). Operational data only: names,
 * file numbers, turn numbers, times and statuses. Never clinical content (reasons, notes,
 * SOAP, vitals, allergies), and no phone numbers.
 */

/** Pet and owner as a dashboard row shows them. */
export type TodayPatient = {
  id: string
  name: string
  fileNumber: string
  ownerName: string
}

/** One of today's queue entries. Cancelled entries (registered by mistake) are left out. */
export type TodayArrival = {
  entryId: string
  turnNumber: number
  status: QueueStatus
  isEmergency: boolean
  /** ISO instant. */
  arrivedAt: string
  patient: TodayPatient
}

/** A patient attended on an earlier day who is not in today's queue. */
export type RecentPatient = TodayPatient & {
  /** ISO instant of the arrival of their last attended visit. */
  lastVisitAt: string
}

export type TodaySummary = {
  /** Clinic-local `YYYY-MM-DD`. */
  clinicDate: string
  /** ISO instant the summary was computed at (wait times are relative to it). */
  generatedAt: string
  /** What the next arrival will be told. */
  nextTurnNumber: number
  /** WAITING + CALLED · IN_CONSULTATION · DONE. No-shows and cancelled entries are not counted. */
  counts: { waiting: number; inAttention: number; attended: number }
  emergencies: {
    /** Emergencies still waiting (WAITING or CALLED). */
    count: number
    /** The one that has waited longest. */
    oldest: { petName: string; turnNumber: number; arrivedAt: string } | null
  }
  /** Minutes the longest-waiting entry has waited, or null when nobody is waiting. */
  longestWaitMinutes: number | null
  /** Most recent first, capped (see TODAY_ARRIVALS_LIMIT). */
  arrivals: TodayArrival[]
  /** All of today's (non-cancelled) arrivals, for «y N más». */
  arrivalsTotal: number
  /** Most recent first, capped (see RECENT_PATIENTS_LIMIT). */
  recentlyAttended: RecentPatient[]
  /**
   * Consultations still in draft from earlier days. `null` when the user lacks
   * `consultations:read`: the query isn't run and the item isn't shown.
   */
  openConsultations: { count: number; consultationId: string | null } | null
}
