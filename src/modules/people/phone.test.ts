import { describe, expect, it } from 'vitest'

import { canonicalPhone, formatPhone, maskPhone } from './phone'

describe('phone', () => {
  it('accepts local and +503 forms', () => {
    expect(canonicalPhone('7123-4567')).toBe('71234567')
    expect(canonicalPhone('+503 7123 4567')).toBe('71234567')
    expect(canonicalPhone('50371234567')).toBe('71234567')
  })

  it('rejects wrong lengths', () => {
    expect(canonicalPhone('7123-456')).toBeNull()
    expect(canonicalPhone('1 7123 4567')).toBeNull()
  })

  it('formats and masks', () => {
    expect(formatPhone('71234567')).toBe('7123-4567')
    expect(maskPhone('71234567')).toBe('••••-4567')
  })
})
