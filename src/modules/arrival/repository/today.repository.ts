import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { ConsultationStatus, QueueStatus } from '@/generated/prisma/enums'
import { prisma } from '@/lib/prisma'

/**
 * Read-only queries behind the /llegada «today» dashboard. Every query selects its
 * fields explicitly: names, file numbers, turns, times and statuses only. No reasons,
 * notes, phones or clinical fields.
 */

const PATIENT_SUMMARY_SELECT = {
  id: true,
  name: true,
  fileNumber: true,
  owner: { select: { firstNames: true, lastNames: true } },
} satisfies Prisma.PatientSelect

export const TODAY_ENTRY_SELECT = {
  id: true,
  turnNumber: true,
  status: true,
  isEmergency: true,
  arrivedAt: true,
  patient: { select: PATIENT_SUMMARY_SELECT },
} satisfies Prisma.QueueEntrySelect

export const RECENT_ENTRY_SELECT = {
  arrivedAt: true,
  patient: { select: PATIENT_SUMMARY_SELECT },
} satisfies Prisma.QueueEntrySelect

export type TodayEntryRow = Prisma.QueueEntryGetPayload<{ select: typeof TODAY_ENTRY_SELECT }>
export type RecentEntryRow = Prisma.QueueEntryGetPayload<{ select: typeof RECENT_ENTRY_SELECT }>

export const todayRepository = {
  /** Today's clinic day (null before the first arrival): the last turn handed out. */
  findClinicDay(date: Date) {
    return prisma.clinicDay.findUnique({ where: { date }, select: { lastTurnNumber: true } })
  },

  /** Every entry of the day except cancelled ones (registered by mistake, withdrawn). */
  findDayEntries(date: Date) {
    return prisma.queueEntry.findMany({
      where: { clinicDay: { date }, status: { not: QueueStatus.CANCELLED } },
      select: TODAY_ENTRY_SELECT,
      orderBy: [{ arrivedAt: 'desc' }, { turnNumber: 'desc' }],
    })
  },

  /** Attended entries of live patients on clinic days in [from, before), most recent first. */
  findAttendedBetween(from: Date, before: Date, limit: number) {
    return prisma.queueEntry.findMany({
      where: {
        status: QueueStatus.DONE,
        clinicDay: { date: { gte: from, lt: before } },
        patient: { deletedAt: null },
      },
      select: RECENT_ENTRY_SELECT,
      orderBy: { arrivedAt: 'desc' },
      take: limit,
    })
  },

  /**
   * Active draft consultations created before `before`: the count, plus up to two ids
   * (enough to tell «exactly one» apart). Only ids leave this query, never clinical fields.
   */
  async findOpenConsultationsBefore(before: Date) {
    const where = {
      status: ConsultationStatus.DRAFT,
      deletedAt: null,
      createdAt: { lt: before },
    } satisfies Prisma.ConsultationWhereInput
    const [count, rows] = await Promise.all([
      prisma.consultation.count({ where }),
      prisma.consultation.findMany({ where, select: { id: true }, orderBy: { createdAt: 'asc' }, take: 2 }),
    ])
    return { count, ids: rows.map((row) => row.id) }
  },
}
