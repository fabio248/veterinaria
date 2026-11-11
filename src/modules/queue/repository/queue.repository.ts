import 'server-only'

import { randomUUID } from 'node:crypto'

import type { Prisma } from '@/generated/prisma/client'
import { QueueStatus } from '@/generated/prisma/enums'
import { prisma } from '@/lib/prisma'

import { ACTIVE_STATUSES } from '../constants'

type Db = Prisma.TransactionClient | typeof prisma

export const ENTRY_VIEW_INCLUDE = {
  patient: { include: { owner: true, _count: { select: { visits: true, medicalRecords: true } } } },
  broughtBy: true,
  visit: { select: { id: true } },
} satisfies Prisma.QueueEntryInclude

export type EntryWithRelations = Prisma.QueueEntryGetPayload<{ include: typeof ENTRY_VIEW_INCLUDE }>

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

  create(tx: Prisma.TransactionClient, data: Prisma.QueueEntryUncheckedCreateInput) {
    return tx.queueEntry.create({ data, include: ENTRY_VIEW_INCLUDE })
  },

  addEvent(tx: Prisma.TransactionClient, data: Prisma.QueueEventUncheckedCreateInput) {
    return tx.queueEvent.create({ data })
  },

  /** Compare-and-swap: only moves the entry if it is still in one of `from`. Returns rows changed. */
  async transition(
    tx: Prisma.TransactionClient,
    id: string,
    from: readonly QueueStatus[],
    data: Prisma.QueueEntryUncheckedUpdateManyInput,
  ) {
    const result = await tx.queueEntry.updateMany({ where: { id, status: { in: [...from] } }, data })
    return result.count
  },

  /** Today's entries in display order: emergencies first, then stored order, then turn. */
  findDayEntries(db: Db, clinicDayId: string) {
    return db.queueEntry.findMany({
      where: { clinicDayId },
      include: ENTRY_VIEW_INCLUDE,
      orderBy: [{ isEmergency: 'desc' }, { sortKey: 'asc' }, { turnNumber: 'asc' }],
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

  setSortKey(tx: Prisma.TransactionClient, id: string, sortKey: number) {
    return tx.queueEntry.update({ where: { id }, data: { sortKey } })
  },

  /**
   * Lazy end-of-day: past days' WAITING/CALLED entries become automatic no-shows.
   * Idempotent; a no-op after the first run of the day.
   */
  async closePastDays(tx: Prisma.TransactionClient, clinicDate: string) {
    await tx.$executeRaw`
      WITH past AS (
        SELECT id FROM clinic_days WHERE date < ${clinicDate}::date AND "closedAt" IS NULL FOR UPDATE
      ),
      upd AS (
        UPDATE queue_entries SET status = 'NO_SHOW', "closedAt" = now(), "noShowAuto" = true
        WHERE "clinicDayId" IN (SELECT id FROM past) AND status IN ('WAITING', 'CALLED')
      )
      UPDATE clinic_days SET "closedAt" = now() WHERE id IN (SELECT id FROM past)`
  },
}
