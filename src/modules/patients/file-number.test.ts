import { describe, expect, it } from 'vitest'

import { autoFileNumber, canonicalFileNumber, isValidFileNumber } from './file-number'

describe('canonicalFileNumber', () => {
  it('trims, collapses spaces and uppercases', () => {
    expect(canonicalFileNumber('  a-123   b ')).toBe('A-123 B')
  })

  it('folds keyboard dash variants', () => {
    expect(canonicalFileNumber('2026–17')).toBe('2026-17')
    expect(canonicalFileNumber('2026−17')).toBe('2026-17')
  })

  it('applies NFKC (full-width digits)', () => {
    expect(canonicalFileNumber('２０２６-１')).toBe('2026-1')
  })

  it('keeps padded and unpadded numbers distinct', () => {
    expect(canonicalFileNumber('2026-0017')).not.toBe(canonicalFileNumber('2026-17'))
  })
})

describe('isValidFileNumber', () => {
  it('requires 1–20 characters without control characters', () => {
    expect(isValidFileNumber('2026-1')).toBe(true)
    expect(isValidFileNumber('')).toBe(false)
    expect(isValidFileNumber('X'.repeat(21))).toBe(false)
    expect(isValidFileNumber('A\u0007B')).toBe(false)
  })
})

describe('autoFileNumber', () => {
  it('uses the year and an unpadded counter', () => {
    expect(autoFileNumber(2026, 17)).toBe('2026-17')
  })
})
