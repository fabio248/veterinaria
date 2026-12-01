import { describe, expect, it } from 'vitest'

import { clinicDayStart, clinicToday, clinicYear, dateOnly } from './clinic-date'

describe('clinicToday', () => {
  it('uses El Salvador time, not UTC', () => {
    // 2027-01-01 03:00 UTC is still 2026-12-31 21:00 in San Salvador.
    expect(clinicToday(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31')
    expect(clinicYear(new Date('2027-01-01T03:00:00Z'))).toBe(2026)
  })

  it('rolls over at local midnight', () => {
    expect(clinicToday(new Date('2027-01-01T06:00:00Z'))).toBe('2027-01-01')
  })
})

describe('dateOnly', () => {
  it('maps to UTC midnight', () => {
    expect(dateOnly('2026-11-10').toISOString()).toBe('2026-11-10T00:00:00.000Z')
  })
})

describe('clinicDayStart', () => {
  it('is local midnight in San Salvador, as a UTC instant', () => {
    expect(clinicDayStart('2026-12-01').toISOString()).toBe('2026-12-01T06:00:00.000Z')
  })

  it('round-trips through clinicToday', () => {
    const start = clinicDayStart('2027-01-01')
    expect(clinicToday(start)).toBe('2027-01-01')
    expect(clinicToday(new Date(start.getTime() - 1))).toBe('2026-12-31')
  })
})
