import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { rememberedQueueSearch, rememberQueueScroll, rememberQueueSearch, savedQueueScroll } from './queue-return'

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

  it('remembers nothing by default (the default view)', () => {
    expect(rememberedQueueSearch()).toBe('')
  })

  it('remembers the view the user left', () => {
    rememberQueueSearch('ver=atendidos')
    expect(rememberedQueueSearch()).toBe('ver=atendidos')
    rememberQueueSearch('?ver=cancelados')
    expect(rememberedQueueSearch()).toBe('ver=cancelados')
    rememberQueueSearch('')
    expect(rememberedQueueSearch()).toBe('')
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
    expect(rememberedQueueSearch()).toBe('')
    expect(savedQueueScroll('')).toBeNull()
  })
})
