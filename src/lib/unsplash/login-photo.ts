import 'server-only'

import { z } from 'zod'

import { env } from '@/lib/config'

/** A photo hotlinked from Unsplash, with the credit its API guidelines require. */
export type UnsplashPhoto = {
  /** `urls.raw`: resized per request through its imgix parameters (see UnsplashImage). */
  src: string
  photographer: string
  photographerUrl: string
  unsplashUrl: string
}

/** Searched on every refresh of the cached batch. */
export const LOGIN_PHOTO_QUERY = 'veterinary'
/** The `utm_source` Unsplash asks for in every credit link: the app's name. */
export const UNSPLASH_UTM_SOURCE = 'clinica_ues'

// One API request fetches a batch of 30 random photos, kept for an hour; each visit picks one of
// them. That's ~24 requests a day, well under the 50 per hour of a new ("demo") Unsplash app.
const BATCH_SIZE = 30
const BATCH_TTL_SECONDS = 60 * 60
// The login page waits for this request, so don't let a slow API hold it up.
const TIMEOUT_MS = 3000

const photoSchema = z.object({
  urls: z.object({ raw: z.url({ protocol: /^https$/, hostname: /^images\.unsplash\.com$/ }) }),
  user: z.object({ name: z.string().min(1), links: z.object({ html: z.url() }) }),
  links: z.object({ html: z.url() }),
})
const batchSchema = z.array(photoSchema).min(1)

function withReferral(url: string): string {
  const withUtm = new URL(url)
  withUtm.searchParams.set('utm_source', UNSPLASH_UTM_SOURCE)
  withUtm.searchParams.set('utm_medium', 'referral')
  return withUtm.toString()
}

/**
 * A random Unsplash photo for the login page, or `null` to show the bundled one: when no access
 * key is configured, or the API fails or answers with something unexpected.
 */
export async function fetchLoginPhoto(accessKey: string, pick: (count: number) => number = randomIndex) {
  const url = new URL('https://api.unsplash.com/photos/random')
  url.searchParams.set('query', LOGIN_PHOTO_QUERY)
  url.searchParams.set('orientation', 'portrait')
  url.searchParams.set('content_filter', 'high')
  url.searchParams.set('count', String(BATCH_SIZE))

  try {
    const response = await fetch(url, {
      headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
      next: { revalidate: BATCH_TTL_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) {
      console.error(`Unsplash random photo request failed with HTTP ${response.status}`)
      return null
    }
    const batch = batchSchema.safeParse(await response.json())
    if (!batch.success) {
      console.error('Unsplash random photo response had an unexpected shape', z.prettifyError(batch.error))
      return null
    }
    const photo = batch.data[pick(batch.data.length)]
    return {
      src: photo.urls.raw,
      photographer: photo.user.name,
      photographerUrl: withReferral(photo.user.links.html),
      unsplashUrl: withReferral('https://unsplash.com/'),
    } satisfies UnsplashPhoto
  } catch (error) {
    console.error('Unsplash random photo request failed', error)
    return null
  }
}

function randomIndex(count: number): number {
  return Math.floor(Math.random() * count)
}

/** The login page's photo for this visit; `null` means the bundled clinic photo. */
export async function getLoginPhoto(): Promise<UnsplashPhoto | null> {
  const config = env.unsplashConfig()
  return config.enabled ? fetchLoginPhoto(config.accessKey) : null
}
