import { describe, expect, it } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'

import { canTransition, nextTurnNumber } from './constants'

describe('canTransition', () => {
  it('lets a waiting entry be cancelled and restored', () => {
    expect(canTransition(QueueStatus.WAITING, QueueStatus.CANCELLED)).toBe(true)
    expect(canTransition(QueueStatus.CANCELLED, QueueStatus.WAITING)).toBe(true)
  })

  it('reopens a finished visit only back into consultation', () => {
    expect(canTransition(QueueStatus.DONE, QueueStatus.IN_CONSULTATION)).toBe(true)
    expect(canTransition(QueueStatus.DONE, QueueStatus.WAITING)).toBe(false)
  })

  it('does not cancel an entry already in consultation', () => {
    expect(canTransition(QueueStatus.IN_CONSULTATION, QueueStatus.CANCELLED)).toBe(false)
  })
})

describe('nextTurnNumber', () => {
  it('starts the day at 1 and follows the last turn handed out', () => {
    expect(nextTurnNumber(undefined)).toBe(1)
    expect(nextTurnNumber(0)).toBe(1)
    expect(nextTurnNumber(11)).toBe(12)
  })
})
