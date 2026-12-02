import { describe, expect, it } from 'vitest'

import { emailConfigSchema } from './email.config'

const APP_PASSWORD = 'abcd efgh ijkl mnop'

describe('emailConfigSchema', () => {
  it('sends through Gmail when both variables are set, without the spaces Google shows', () => {
    expect(emailConfigSchema.parse({ user: 'clinica@gmail.com', appPassword: APP_PASSWORD, required: true })).toEqual({
      transport: 'gmail',
      user: 'clinica@gmail.com',
      appPassword: 'abcdefghijklmnop',
    })
  })

  it('logs emails instead of sending them when neither is set outside production', () => {
    expect(emailConfigSchema.parse({ required: false })).toEqual({ transport: 'log' })
  })

  it('fails at boot in production without the variables', () => {
    expect(() => emailConfigSchema.parse({ required: true })).toThrow('required in production')
  })

  it.each([
    { user: 'clinica@gmail.com', appPassword: undefined },
    { user: undefined, appPassword: APP_PASSWORD },
  ])('rejects only one of the two variables ($user, $appPassword)', (input) => {
    expect(() => emailConfigSchema.parse({ ...input, required: false })).toThrow('or neither')
  })

  it('rejects a value that is not an app password (e.g. the account password)', () => {
    expect(() =>
      emailConfigSchema.parse({ user: 'clinica@gmail.com', appPassword: 'mi-clave', required: false }),
    ).toThrow('16-letter app password')
  })
})
