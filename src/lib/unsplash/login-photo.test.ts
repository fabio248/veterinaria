import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/config', () => ({ env: { unsplashConfig: () => ({ enabled: false }) } }))

const { fetchLoginPhoto, getLoginPhoto } = await import('./login-photo')

function apiPhoto(name: string) {
  return {
    urls: { raw: `https://images.unsplash.com/photo-${name}?ixid=abc&ixlib=rb-4.1.0` },
    user: { name, links: { html: `https://unsplash.com/@${name}` } },
    links: { html: `https://unsplash.com/photos/${name}` },
  }
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  fetchMock.mockReset()
})

describe('fetchLoginPhoto', () => {
  it('asks for a batch of portrait veterinary photos with the access key, cached for an hour', async () => {
    fetchMock.mockResolvedValue(Response.json([apiPhoto('ana')]))

    await fetchLoginPhoto('key-123')

    const [url, init] = fetchMock.mock.calls[0]
    const requested = new URL(String(url))
    expect(requested.origin + requested.pathname).toBe('https://api.unsplash.com/photos/random')
    expect(Object.fromEntries(requested.searchParams)).toMatchObject({
      query: 'veterinary',
      orientation: 'portrait',
      count: '30',
    })
    expect(init?.headers).toMatchObject({ Authorization: 'Client-ID key-123' })
    expect(init?.next).toEqual({ revalidate: 3600 })
  })

  it('returns the picked photo with credit links that carry the referral parameters', async () => {
    fetchMock.mockResolvedValue(Response.json([apiPhoto('ana'), apiPhoto('luis')]))

    const photo = await fetchLoginPhoto('key-123', () => 1)

    expect(photo).toEqual({
      src: 'https://images.unsplash.com/photo-luis?ixid=abc&ixlib=rb-4.1.0',
      photographer: 'luis',
      photographerUrl: 'https://unsplash.com/@luis?utm_source=clinica_ues&utm_medium=referral',
      unsplashUrl: 'https://unsplash.com/?utm_source=clinica_ues&utm_medium=referral',
    })
  })

  it.each([
    ['an HTTP error (bad key, rate limit)', () => fetchMock.mockResolvedValue(new Response('Rate Limit Exceeded', { status: 403 }))],
    ['a network error or timeout', () => fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'))],
    ['an empty batch', () => fetchMock.mockResolvedValue(Response.json([]))],
    [
      'a photo hosted outside images.unsplash.com',
      () => fetchMock.mockResolvedValue(Response.json([{ ...apiPhoto('ana'), urls: { raw: 'https://evil.example/x.jpg' } }])),
    ],
  ])('falls back to the bundled photo on %s', async (_case, arrange) => {
    arrange()

    expect(await fetchLoginPhoto('key-123')).toBeNull()
    expect(console.error).toHaveBeenCalled()
  })
})

describe('getLoginPhoto', () => {
  it('uses the bundled photo without calling the API when no access key is configured', async () => {
    expect(await getLoginPhoto()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
