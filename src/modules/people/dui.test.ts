import { describe, expect, it } from 'vitest'

import { canonicalDui, formatDui, formatDuiInput, isValidDuiDigits, maskDui, parseDui } from './dui'

describe('DUI', () => {
  it('accepts the hyphenated and plain forms', () => {
    expect(parseDui('04512345-3')).toBe('045123453')
    expect(parseDui(' 045123453 ')).toBe('045123453')
    expect(parseDui('0451234-53')).toBeNull()
    expect(parseDui('4512345-3')).toBeNull()
  })

  it('validates the check digit', () => {
    expect(isValidDuiDigits('045123453')).toBe(true)
    expect(isValidDuiDigits('045123454')).toBe(false)
    // Sum divisible by 10 → check digit 0.
    expect(isValidDuiDigits('000000000')).toBe(true)
  })

  it('canonicalizes only valid DUIs', () => {
    expect(canonicalDui('04512345-3')).toBe('045123453')
    expect(canonicalDui('04512345-9')).toBeNull()
  })

  it('formats and masks', () => {
    expect(formatDui('045123453')).toBe('04512345-3')
    expect(maskDui('045123453')).toBe('········-3')
  })

  it('masks input as 00000000-0 while typing', () => {
    expect(formatDuiInput('0451')).toBe('0451')
    expect(formatDuiInput('04512345')).toBe('04512345')
    expect(formatDuiInput('045123453')).toBe('04512345-3')
    expect(formatDuiInput('04512345-39')).toBe('04512345-3')
    expect(formatDuiInput('0451 2345-3')).toBe('04512345-3')
  })
})
