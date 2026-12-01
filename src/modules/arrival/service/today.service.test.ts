/**
 * Unit tests of the /llegada «today» summary. The repository is mocked: no database.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'
import type { PermissionKey, SessionUser } from '@/lib/auth/types'

vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUser: async () => null }))

const repo = vi.hoisted(() => ({
  findClinicDay: vi.fn(),
  findDayEntries: vi.fn(),
  findAttendedBetween: vi.fn(),
  findOpenConsultationsBefore: vi.fn(),
}))
vi.mock('../repository/today.repository', () => ({ todayRepository: repo }))

const { ForbiddenError } = await import('@/lib/auth/authorize')
const { RECENT_DAYS, RECENT_PATIENTS_LIMIT, TODAY_ARRIVALS_LIMIT, shapeTodaySummary, todayService } = await import(
  './today.service'
)

// 2026-12-01 10:58 in San Salvador (UTC−6).
const NOW = new Date('2026-12-01T16:58:00Z')

function userWith(...permissions: PermissionKey[]): SessionUser {
  return { id: 'u1', name: 'Recepción', email: 'r@test.invalid', active: true, role: { key: 'x', name: 'X' }, permissions }
}

let sequence = 0
function patient(name: string, id = `p-${name}`) {
  return { id, name, fileNumber: `2026-${++sequence}`, owner: { firstNames: 'Ana', lastNames: 'López ' } }
}

function entry(
  turnNumber: number,
  status: QueueStatus,
  arrivedAt: string,
  options: { isEmergency?: boolean; patient?: ReturnType<typeof patient> } = {},
) {
  return {
    id: `e${turnNumber}`,
    turnNumber,
    status,
    isEmergency: options.isEmergency ?? false,
    arrivedAt: new Date(arrivedAt),
    patient: options.patient ?? patient(`Pet${turnNumber}`),
  }
}

function attended(pet: ReturnType<typeof patient>, arrivedAt: string) {
  return { arrivedAt: new Date(arrivedAt), patient: pet }
}

const EMPTY = { lastTurnNumber: null, entries: [], attended: [] }

describe('shapeTodaySummary', () => {
  it('maps queue statuses to the three counts and leaves no-shows out', () => {
    const summary = shapeTodaySummary(
      {
        ...EMPTY,
        entries: [
          entry(1, QueueStatus.DONE, '2026-12-01T14:00:00Z'),
          entry(2, QueueStatus.DONE, '2026-12-01T14:10:00Z'),
          entry(3, QueueStatus.IN_CONSULTATION, '2026-12-01T14:20:00Z'),
          entry(4, QueueStatus.WAITING, '2026-12-01T14:30:00Z'),
          entry(5, QueueStatus.CALLED, '2026-12-01T14:40:00Z'),
          entry(6, QueueStatus.NO_SHOW, '2026-12-01T14:50:00Z'),
        ],
      },
      NOW,
    )
    expect(summary.counts).toEqual({ waiting: 2, inAttention: 1, attended: 2 })
    expect(summary.arrivalsTotal).toBe(6)
  })

  it('computes the next turn from the clinic day, or 1 before the first arrival', () => {
    expect(shapeTodaySummary({ ...EMPTY, lastTurnNumber: 11 }, NOW).nextTurnNumber).toBe(12)
    expect(shapeTodaySummary(EMPTY, NOW).nextTurnNumber).toBe(1)
  })

  it('reports the longest wait among waiting and called entries only', () => {
    const summary = shapeTodaySummary(
      {
        ...EMPTY,
        entries: [
          // In consultation since earlier: not waiting.
          entry(1, QueueStatus.IN_CONSULTATION, '2026-12-01T15:00:00Z'),
          entry(2, QueueStatus.CALLED, '2026-12-01T16:20:00Z'),
          entry(3, QueueStatus.WAITING, '2026-12-01T16:40:30Z'),
        ],
      },
      NOW,
    )
    expect(summary.longestWaitMinutes).toBe(38)
  })

  it('has no longest wait when nobody is waiting', () => {
    const summary = shapeTodaySummary({ ...EMPTY, entries: [entry(1, QueueStatus.DONE, '2026-12-01T15:00:00Z')] }, NOW)
    expect(summary.longestWaitMinutes).toBeNull()
  })

  it('counts waiting emergencies and names the one that has waited longest', () => {
    const summary = shapeTodaySummary(
      {
        ...EMPTY,
        entries: [
          entry(7, QueueStatus.WAITING, '2026-12-01T16:30:00Z', { isEmergency: true, patient: patient('Toby') }),
          entry(9, QueueStatus.CALLED, '2026-12-01T16:20:00Z', { isEmergency: true, patient: patient('Rocky') }),
          // Already being attended: no longer an emergency in wait.
          entry(3, QueueStatus.IN_CONSULTATION, '2026-12-01T15:00:00Z', { isEmergency: true }),
        ],
      },
      NOW,
    )
    expect(summary.emergencies).toEqual({
      count: 2,
      oldest: { petName: 'Rocky', turnNumber: 9, arrivedAt: '2026-12-01T16:20:00.000Z' },
    })
  })

  it('lists today’s arrivals most recent first, capped, with names but no phone or clinical fields', () => {
    const entries = Array.from({ length: TODAY_ARRIVALS_LIMIT + 2 }, (_, i) =>
      entry(i + 1, QueueStatus.WAITING, `2026-12-01T15:${String(i).padStart(2, '0')}:00Z`),
    )
    const summary = shapeTodaySummary({ ...EMPTY, entries }, NOW)
    expect(summary.arrivals).toHaveLength(TODAY_ARRIVALS_LIMIT)
    expect(summary.arrivals[0].turnNumber).toBe(TODAY_ARRIVALS_LIMIT + 2)
    expect(summary.arrivalsTotal).toBe(TODAY_ARRIVALS_LIMIT + 2)
    expect(Object.keys(summary.arrivals[0]).sort()).toEqual(
      ['arrivedAt', 'entryId', 'isEmergency', 'patient', 'status', 'turnNumber'].sort(),
    )
    expect(Object.keys(summary.arrivals[0].patient).sort()).toEqual(['fileNumber', 'id', 'name', 'ownerName'])
    expect(summary.arrivals[0].patient.ownerName).toBe('Ana López')
  })

  it('offers recently attended patients once each, skipping anyone already in today’s queue', () => {
    const canela = patient('Canela')
    const toby = patient('Toby')
    const luna = patient('Luna')
    const summary = shapeTodaySummary(
      {
        ...EMPTY,
        entries: [entry(1, QueueStatus.NO_SHOW, '2026-12-01T15:00:00Z', { patient: luna })],
        attended: [
          attended(canela, '2026-11-24T16:00:00Z'),
          attended(luna, '2026-11-23T16:00:00Z'),
          attended(canela, '2026-11-21T16:00:00Z'),
          attended(toby, '2026-11-20T16:00:00Z'),
        ],
      },
      NOW,
    )
    expect(summary.recentlyAttended.map((p) => [p.name, p.lastVisitAt])).toEqual([
      ['Canela', '2026-11-24T16:00:00.000Z'],
      ['Toby', '2026-11-20T16:00:00.000Z'],
    ])
  })

  it('caps the recently attended list', () => {
    const attendedRows = Array.from({ length: RECENT_PATIENTS_LIMIT + 3 }, (_, i) =>
      attended(patient(`Pet${i}`), '2026-11-24T16:00:00Z'),
    )
    expect(shapeTodaySummary({ ...EMPTY, attended: attendedRows }, NOW).recentlyAttended).toHaveLength(
      RECENT_PATIENTS_LIMIT,
    )
  })

  it('gives the consultation id only when exactly one is open', () => {
    expect(shapeTodaySummary({ ...EMPTY, openConsultations: { count: 1, ids: ['c1'] } }, NOW).openConsultations).toEqual({
      count: 1,
      consultationId: 'c1',
    })
    expect(
      shapeTodaySummary({ ...EMPTY, openConsultations: { count: 3, ids: ['c1', 'c2'] } }, NOW).openConsultations,
    ).toEqual({ count: 3, consultationId: null })
    expect(shapeTodaySummary(EMPTY, NOW).openConsultations).toBeNull()
  })
})

describe('todayService.summary', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repo.findClinicDay.mockResolvedValue({ lastTurnNumber: 4 })
    repo.findDayEntries.mockResolvedValue([])
    repo.findAttendedBetween.mockResolvedValue([])
    repo.findOpenConsultationsBefore.mockResolvedValue({ count: 1, ids: ['c1'] })
  })

  it('refuses users without queue:manage before touching the database', async () => {
    await expect(todayService.summary(userWith('consultations:read'), NOW)).rejects.toBeInstanceOf(ForbiddenError)
    expect(repo.findClinicDay).not.toHaveBeenCalled()
    expect(repo.findDayEntries).not.toHaveBeenCalled()
    expect(repo.findOpenConsultationsBefore).not.toHaveBeenCalled()
  })

  it('never runs the consultations query without consultations:read', async () => {
    const summary = await todayService.summary(userWith('queue:manage', 'patients:read'), NOW)
    expect(repo.findOpenConsultationsBefore).not.toHaveBeenCalled()
    expect(summary.openConsultations).toBeNull()
    expect(summary.nextTurnNumber).toBe(5)
  })

  it('counts open consultations created before the clinic day started, with consultations:read', async () => {
    const summary = await todayService.summary(userWith('queue:manage', 'consultations:read'), NOW)
    // Local midnight in San Salvador.
    expect(repo.findOpenConsultationsBefore).toHaveBeenCalledWith(new Date('2026-12-01T06:00:00Z'))
    expect(summary.openConsultations).toEqual({ count: 1, consultationId: 'c1' })
  })

  it('reads today by the clinic date and looks back RECENT_DAYS days for attended patients', async () => {
    await todayService.summary(userWith('queue:manage'), NOW)
    const today = new Date('2026-12-01T00:00:00Z')
    expect(repo.findClinicDay).toHaveBeenCalledWith(today)
    expect(repo.findDayEntries).toHaveBeenCalledWith(today)
    expect(repo.findAttendedBetween).toHaveBeenCalledWith(
      new Date(today.getTime() - RECENT_DAYS * 86_400_000),
      today,
      expect.any(Number),
    )
  })
})
