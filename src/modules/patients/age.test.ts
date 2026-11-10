import { describe, expect, it } from 'vitest'

import { AGE_UNIT, estimateBirthDate } from './age'

describe('estimateBirthDate', () => {
  it('goes back whole years to day 1 of the month', () => {
    expect(estimateBirthDate('2026-11-10', 2, AGE_UNIT.YEARS)).toBe('2024-11-01')
  })

  it('crosses year boundaries in months', () => {
    expect(estimateBirthDate('2026-02-20', 8, AGE_UNIT.MONTHS)).toBe('2025-06-01')
  })

  it('treats «menos de 1 mes» as 15 days ago', () => {
    expect(estimateBirthDate('2026-03-05', 0, AGE_UNIT.MONTHS)).toBe('2026-02-18')
  })

  it('rejects out-of-range ages', () => {
    expect(() => estimateBirthDate('2026-11-10', 31, AGE_UNIT.YEARS)).toThrow(RangeError)
    expect(() => estimateBirthDate('2026-11-10', 24, AGE_UNIT.MONTHS)).toThrow(RangeError)
    expect(() => estimateBirthDate('2026-11-10', 1.5, AGE_UNIT.YEARS)).toThrow(RangeError)
  })
})
