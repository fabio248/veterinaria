import { describe, expect, it } from 'vitest'

import { unsplashConfigSchema } from './unsplash.config'

describe('unsplashConfigSchema', () => {
  it('enables the random login photo when the access key is set', () => {
    expect(unsplashConfigSchema.parse({ accessKey: ' abc123 ' })).toEqual({ enabled: true, accessKey: 'abc123' })
  })

  it('falls back to the bundled photo without a key', () => {
    expect(unsplashConfigSchema.parse({})).toEqual({ enabled: false })
  })
})
