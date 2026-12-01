/**
 * The dashboard summary loader: a failure becomes null (the search still renders), while
 * Next's control-flow errors keep propagating. The service is mocked: no database.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SessionUser } from '@/lib/auth/types'

const service = vi.hoisted(() => ({ summary: vi.fn() }))
vi.mock('@/modules/arrival/service/today.service', () => ({ todayService: service }))

const { redirect } = await import('next/navigation')
const { loadTodaySummary } = await import('./load-today-summary')

const user: SessionUser = {
  id: 'u1',
  name: 'Recepción',
  email: 'r@test.invalid',
  active: true,
  role: { key: 'x', name: 'X' },
  permissions: ['queue:manage'],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('loadTodaySummary', () => {
  it('returns the summary', async () => {
    service.summary.mockResolvedValue({ nextTurnNumber: 3 })
    await expect(loadTodaySummary(user)).resolves.toEqual({ nextTurnNumber: 3 })
    expect(service.summary).toHaveBeenCalledWith(user)
  })

  it('turns a failure into null and logs it', async () => {
    const failure = new Error('connection refused')
    service.summary.mockRejectedValue(failure)
    await expect(loadTodaySummary(user)).resolves.toBeNull()
    expect(console.error).toHaveBeenCalledWith(expect.any(String), failure)
  })

  it('lets a Next redirect through', async () => {
    service.summary.mockImplementation(async () => redirect('/iniciar-sesion'))
    await expect(loadTodaySummary(user)).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
  })
})
