import 'server-only'

import { QueueStatus } from '@/generated/prisma/enums'
import { can, ForbiddenError } from '@/lib/auth/authorize'
import type { PermissionKey, SessionUser } from '@/lib/auth/types'
import { clinicDayStart, clinicToday, dateOnly } from '@/lib/time/clinic-date'
import { CONSULTATION_PERMISSIONS } from '@/modules/consultations/constants'
import { nextTurnNumber, WAITING_LIST_STATUSES } from '@/modules/queue/constants'

import { todayRepository, type RecentEntryRow, type TodayEntryRow } from '../repository/today.repository'
import type { RecentPatient, TodayArrival, TodayPatient, TodaySummary } from '../schema/today.schema'

/** The arrival screens' permission (same as the /llegada page). */
export const TODAY_SUMMARY_PERMISSION = 'queue:manage' as const satisfies PermissionKey

export const TODAY_ARRIVALS_LIMIT = 8
export const RECENT_PATIENTS_LIMIT = 5
/** «Atendidos recientemente» looks this many clinic days back (today excluded). */
export const RECENT_DAYS = 14
/** Attended entries read to find RECENT_PATIENTS_LIMIT distinct patients not queued today. */
const RECENT_CANDIDATES = 40

const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

function ownerName(owner: { firstNames: string; lastNames: string }) {
  return `${owner.firstNames} ${owner.lastNames}`.trim()
}

function toPatient(patient: TodayEntryRow['patient']): TodayPatient {
  return { id: patient.id, name: patient.name, fileNumber: patient.fileNumber, ownerName: ownerName(patient.owner) }
}

function minutesSince(from: Date, now: Date) {
  return Math.max(0, Math.floor((now.getTime() - from.getTime()) / MINUTE_MS))
}

export type TodaySummaryRows = {
  lastTurnNumber: number | null
  /** Today's non-cancelled entries (any order). */
  entries: TodayEntryRow[]
  /** Attended entries from earlier days, most recent first. */
  attended: RecentEntryRow[]
  /** Omitted when the user can't read consultations. */
  openConsultations?: { count: number; ids: string[] }
}

/** Pure shaping of the rows into what the dashboard shows. Exported for unit tests. */
export function shapeTodaySummary(rows: TodaySummaryRows, now: Date): TodaySummary {
  const entries = [...rows.entries].sort(
    (a, b) => b.arrivedAt.getTime() - a.arrivedAt.getTime() || b.turnNumber - a.turnNumber,
  )
  const waiting = entries.filter((entry) => WAITING_LIST_STATUSES.includes(entry.status))
  const oldestFirst = (list: TodayEntryRow[]) => [...list].sort((a, b) => a.arrivedAt.getTime() - b.arrivedAt.getTime())
  const longestWaiting = oldestFirst(waiting)[0]
  const emergencies = waiting.filter((entry) => entry.isEmergency)
  const oldestEmergency = oldestFirst(emergencies)[0]

  const arrivals: TodayArrival[] = entries.slice(0, TODAY_ARRIVALS_LIMIT).map((entry) => ({
    entryId: entry.id,
    turnNumber: entry.turnNumber,
    status: entry.status,
    isEmergency: entry.isEmergency,
    arrivedAt: entry.arrivedAt.toISOString(),
    patient: toPatient(entry.patient),
  }))

  // Anyone already in today's queue (waiting, attended or no-show) is not offered again.
  const queuedToday = new Set(entries.map((entry) => entry.patient.id))
  const recentlyAttended: RecentPatient[] = []
  const seen = new Set<string>()
  for (const row of rows.attended) {
    if (recentlyAttended.length === RECENT_PATIENTS_LIMIT) break
    if (queuedToday.has(row.patient.id) || seen.has(row.patient.id)) continue
    seen.add(row.patient.id)
    recentlyAttended.push({ ...toPatient(row.patient), lastVisitAt: row.arrivedAt.toISOString() })
  }

  const open = rows.openConsultations
  return {
    clinicDate: clinicToday(now),
    generatedAt: now.toISOString(),
    nextTurnNumber: nextTurnNumber(rows.lastTurnNumber),
    counts: {
      waiting: waiting.length,
      inAttention: entries.filter((entry) => entry.status === QueueStatus.IN_CONSULTATION).length,
      attended: entries.filter((entry) => entry.status === QueueStatus.DONE).length,
    },
    emergencies: {
      count: emergencies.length,
      oldest: oldestEmergency
        ? {
            petName: oldestEmergency.patient.name,
            turnNumber: oldestEmergency.turnNumber,
            arrivedAt: oldestEmergency.arrivedAt.toISOString(),
          }
        : null,
    },
    longestWaitMinutes: longestWaiting ? minutesSince(longestWaiting.arrivedAt, now) : null,
    arrivals,
    arrivalsTotal: entries.length,
    recentlyAttended,
    openConsultations: open ? { count: open.count, consultationId: open.count === 1 ? (open.ids[0] ?? null) : null } : null,
  }
}

export const todayService = {
  /**
   * Read-only summary of the clinic day for /llegada. Requires `queue:manage`; the open
   * consultations item additionally requires `consultations:read`, and without it that
   * query is never run.
   */
  async summary(user: SessionUser, now: Date = new Date()): Promise<TodaySummary> {
    if (!can(user, TODAY_SUMMARY_PERMISSION)) throw new ForbiddenError(TODAY_SUMMARY_PERMISSION)
    const canReadConsultations = can(user, CONSULTATION_PERMISSIONS.read)

    const clinicDate = clinicToday(now)
    const today = dateOnly(clinicDate)
    const recentFrom = new Date(today.getTime() - RECENT_DAYS * DAY_MS)

    const [day, entries, attended, openConsultations] = await Promise.all([
      todayRepository.findClinicDay(today),
      todayRepository.findDayEntries(today),
      todayRepository.findAttendedBetween(recentFrom, today, RECENT_CANDIDATES),
      canReadConsultations ? todayRepository.findOpenConsultationsBefore(clinicDayStart(clinicDate)) : undefined,
    ])

    return shapeTodaySummary(
      { lastTurnNumber: day?.lastTurnNumber ?? null, entries, attended, openConsultations },
      now,
    )
  },
}
