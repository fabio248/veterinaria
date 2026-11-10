import { describe, expect, it } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'

import { canTransition } from './constants'

describe('canTransition', () => {
  it('lets a waiting entry be cancelled and restored', () => {
    expect(canTransition(QueueStatus.WAITING, QueueStatus.CANCELLED)).toBe(true)
    expect(canTransition(QueueStatus.CANCELLED, QueueStatus.WAITING)).toBe(true)
  })

  it('never reopens a finished visit', () => {
    expect(canTransition(QueueStatus.DONE, QueueStatus.WAITING)).toBe(false)
  })

  it('does not cancel an entry already in consultation', () => {
    expect(canTransition(QueueStatus.IN_CONSULTATION, QueueStatus.CANCELLED)).toBe(false)
  })
})
