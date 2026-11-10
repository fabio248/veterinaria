import { describe, expect, it } from 'vitest'

import { clinicToday, clinicYear, dateOnly } from './clinic-date'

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
