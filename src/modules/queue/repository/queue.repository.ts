import 'server-only'

import { randomUUID } from 'node:crypto'

import type { Prisma } from '@/generated/prisma/client'
import { QueueStatus, VisitStatus } from '@/generated/prisma/enums'
import { prisma } from '@/lib/prisma'

import { ACTIVE_STATUSES } from '../constants'

type Db = Prisma.TransactionClient | typeof prisma

export const ENTRY_VIEW_INCLUDE = {
  patient: {
    include: {
      owner: true,
      // Cancelled visits (put back in the queue) are not history and don't block «Eliminar paciente».
      _count: { select: { visits: { where: { status: { not: VisitStatus.CANCELLED } } }, medicalRecords: true } },
    },
  },
  broughtBy: true,
  attendingBy: { select: { id: true, name: true } },
  visit: { select: { id: true, status: true } },
} satisfies Prisma.QueueEntryInclude

export type EntryWithRelations = Prisma.QueueEntryGetPayload<{ include: typeof ENTRY_VIEW_INCLUDE }>

/** Display order of a day's entries: emergencies first, then stored order, then turn. */
const DAY_ENTRIES_ORDER = [
  { isEmergency: 'desc' },
  { sortKey: 'asc' },
  { turnNumber: 'asc' },
] satisfies Prisma.QueueEntryOrderByWithRelationInput[]

export const queueRepository = {
  /**
   * Creates today's clinic day if needed and row-locks it: the per-day queue mutex.
   * `clinicDate` is `YYYY-MM-DD`; raw SQL supplies the id (Prisma's uuid() is client-side).
   */
  async lockClinicDay(tx: Prisma.TransactionClient, clinicDate: string) {
    const rows = await tx.$queryRaw<{ id: string; lastTurnNumber: number }[]>`
      INSERT INTO clinic_days (id, date) VALUES (${randomUUID()}, ${clinicDate}::date)
      ON CONFLICT (date) DO UPDATE SET date = EXCLUDED.date
      RETURNING id, "lastTurnNumber"`
    return rows[0]
  },

  /** Transaction-scoped lock on an idempotency key, so a concurrent resend waits for the first. */
  async lockRequestKey(tx: Prisma.TransactionClient, clientRequestId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${clientRequestId}))`
  },

  /** Share-locks a live patient so a concurrent delete can't slip in. Null if deleted or missing. */
  async lockLivePatient(tx: Prisma.TransactionClient, patientId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM patients WHERE id = ${patientId} AND "deletedAt" IS NULL FOR SHARE`
    return rows[0] ?? null
  },

  async nextSortKey(tx: Prisma.TransactionClient, clinicDayId: string) {
    const result = await tx.queueEntry.aggregate({ where: { clinicDayId }, _max: { sortKey: true } })
    return (result._max.sortKey ?? 0) + 1
  },

  setLastTurnNumber(tx: Prisma.TransactionClient, clinicDayId: string, lastTurnNumber: number) {
    return tx.clinicDay.update({ where: { id: clinicDayId }, data: { lastTurnNumber } })
  },

  findActiveForPatient(db: Db, clinicDayId: string, patientId: string) {
    return db.queueEntry.findMany({
      where: { clinicDayId, patientId, status: { in: [...ACTIVE_STATUSES] } },
      select: { id: true, turnNumber: true, status: true },
      orderBy: { turnNumber: 'asc' },
    })
  },

  findByRequestKey(db: Db, clientRequestId: string) {
    return db.queueEntry.findUnique({ where: { clientRequestId }, include: ENTRY_VIEW_INCLUDE })
  },

  findById(db: Db, id: string) {
    return db.queueEntry.findUnique({ where: { id }, include: { ...ENTRY_VIEW_INCLUDE, clinicDay: true } })
  },

  /** Today's entries in display order: emergencies first, then stored order, then turn. */
  findDayEntries(db: Db, clinicDayId: string) {
    return db.queueEntry.findMany({
      where: { clinicDayId },
      include: ENTRY_VIEW_INCLUDE,
      orderBy: DAY_ENTRIES_ORDER,
    })
  },

  /**
   * The same rows, include and order as `findDayEntries`, looked up by the day's date: one query
   * for reads that don't need the clinic day itself (the polled snapshot). Empty when the day
   * has no row yet.
   */
  findDayEntriesByDate(db: Db, date: Date) {
    return db.queueEntry.findMany({
      where: { clinicDay: { date } },
      include: ENTRY_VIEW_INCLUDE,
      orderBy: DAY_ENTRIES_ORDER,
    })
  },

  findClinicDay(db: Db, date: Date) {
    return db.clinicDay.findUnique({ where: { date } })
  },

  /** Consultations started on an earlier day and never finished. */
  findOpenFromPreviousDays(db: Db, before: Date) {
    return db.queueEntry.findMany({
      where: { status: QueueStatus.IN_CONSULTATION, clinicDay: { date: { lt: before } } },
      include: ENTRY_VIEW_INCLUDE,
      orderBy: { arrivedAt: 'asc' },
    })
  },

  /**
   * Lazy end-of-day: past days' WAITING/CALLED entries become automatic no-shows.
   * Idempotent; a no-op after the first run of the day. A system action: each
   * entry gets a bitácora row with no actor, in the same statement.
   */
  async closePastDays(tx: Prisma.TransactionClient, clinicDate: string) {
    await tx.$executeRaw`
      WITH past AS (
        SELECT id FROM clinic_days WHERE date < ${clinicDate}::date AND "closedAt" IS NULL FOR UPDATE
      ),
      upd AS (
        UPDATE queue_entries q
        SET status = 'NO_SHOW', "closedAt" = now(), "noShowAuto" = true, "updatedAt" = now(), "updatedById" = NULL
        FROM queue_entries old
        WHERE q.id = old.id AND q."clinicDayId" IN (SELECT id FROM past) AND q.status IN ('WAITING', 'CALLED')
        RETURNING q.id, old.status AS "fromStatus", q."closedAt"
      ),
      logged AS (
        INSERT INTO audit_logs (id, action, "entityType", "entityId", changes)
        SELECT gen_random_uuid()::text, 'UPDATE', 'QueueEntry', upd.id, jsonb_build_object(
          'status', jsonb_build_object('from', upd."fromStatus", 'to', 'NO_SHOW'),
          'closedAt', jsonb_build_object('from', NULL, 'to', to_char(upd."closedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
          'noShowAuto', jsonb_build_object('from', false, 'to', true))
        FROM upd
      )
      UPDATE clinic_days SET "closedAt" = now() WHERE id IN (SELECT id FROM past)`
  },
}
