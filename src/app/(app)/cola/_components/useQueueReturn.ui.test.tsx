import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useQueueReturn } from './useQueueReturn'

const at = (url: string) => window.history.replaceState(null, '', url)
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)))

beforeEach(() => {
  sessionStorage.clear()
  at('/cola')
})
afterEach(() => vi.restoreAllMocks())

describe('useQueueReturn', () => {
  it('restores the view the tab left the queue on when arriving at the bare /cola', () => {
    sessionStorage.setItem('queue:search', '?ver=atendidos')
    renderHook(() => useQueueReturn('/cola', ''))
    expect(window.location.pathname + window.location.search).toBe('/cola?ver=atendidos')
  })

  it('keeps the view in the URL when there is one, and remembers it for next time', () => {
    sessionStorage.setItem('queue:search', '?ver=atendidos')
    at('/cola?ver=en-espera')
    renderHook(() => useQueueReturn('/cola', 'ver=en-espera'))
    expect(window.location.search).toBe('?ver=en-espera')
    expect(sessionStorage.getItem('queue:search')).toBe('?ver=en-espera')
  })

  it('does not overwrite the remembered view before the restored one reaches the URL', () => {
    sessionStorage.setItem('queue:search', '?ver=atendidos')
    const { rerender } = renderHook(({ search }) => useQueueReturn('/cola', search), { initialProps: { search: '' } })
    // First render still has the old (empty) search params: the mirror waits.
    expect(sessionStorage.getItem('queue:search')).toBe('?ver=atendidos')
    rerender({ search: 'ver=atendidos' })
    expect(sessionStorage.getItem('queue:search')).toBe('?ver=atendidos')
    // Back to the whole day: remembered as such, and not restored again on the same visit.
    rerender({ search: '' })
    expect(sessionStorage.getItem('queue:search')).toBe('')
    expect(window.location.search).toBe('?ver=atendidos')
  })

  it('saves the scroll for the view and scrolls back to it on the next visit to the same view', async () => {
    const first = renderHook(() => useQueueReturn('/cola', ''))
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true })
    window.dispatchEvent(new Event('scroll'))
    await frame()
    first.unmount()
    expect(JSON.parse(sessionStorage.getItem('queue:scroll') ?? 'null')).toEqual({ search: '', y: 640 })

    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    renderHook(() => useQueueReturn('/cola', ''))
    await frame()
    expect(scrollTo).toHaveBeenCalledWith(0, 640)
  })

  it('starts another view at the top', async () => {
    sessionStorage.setItem('queue:scroll', JSON.stringify({ search: '?ver=atendidos', y: 640 }))
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    renderHook(() => useQueueReturn('/cola', ''))
    await frame()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
