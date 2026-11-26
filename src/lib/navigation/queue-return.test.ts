import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queueHref, rememberQueueScroll, rememberQueueSearch, savedQueueScroll } from './queue-return'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  }
}

describe('queue-return', () => {
  beforeEach(() => vi.stubGlobal('sessionStorage', memoryStorage()))
  afterEach(() => vi.unstubAllGlobals())

  it('defaults to the bare queue route', () => {
    expect(queueHref()).toBe('/cola')
  })

  it('returns to the view the user left', () => {
    rememberQueueSearch('ver=atendidos')
    expect(queueHref()).toBe('/cola?ver=atendidos')
    rememberQueueSearch('?ver=cancelados')
    expect(queueHref()).toBe('/cola?ver=cancelados')
    rememberQueueSearch('')
    expect(queueHref()).toBe('/cola')
  })

  it('restores scroll only for the same view', () => {
    rememberQueueScroll('ver=atendidos', 420)
    expect(savedQueueScroll('?ver=atendidos')).toBe(420)
    expect(savedQueueScroll('')).toBeNull()
  })

  it('falls back to the default when storage is blocked', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(() => rememberQueueSearch('ver=atendidos')).not.toThrow()
    expect(queueHref()).toBe('/cola')
    expect(savedQueueScroll('')).toBeNull()
  })
})
