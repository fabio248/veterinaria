import { queryOptions } from '@tanstack/react-query'

import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import type { OwnerLookupResult } from '@/modules/arrival/schema/arrival.schema'
import type { SearchResult } from '@/modules/arrival/schema/search.schema'

/** Results stay fresh while the receptionist refines a search; any arrival write invalidates them. */
const SEARCH_STALE_MS = 30_000
const OWNER_LOOKUP_STALE_MS = 30_000

export const arrivalKeys = {
  all: ['arrival'] as const,
  searches: () => [...arrivalKeys.all, 'search'] as const,
  search: (q: string) => [...arrivalKeys.searches(), q] as const,
  ownerLookups: () => [...arrivalKeys.all, 'owner-lookup'] as const,
  ownerLookup: (owner: { phone: string; dui: string }) => [...arrivalKeys.ownerLookups(), owner] as const,
}

export const arrivalQueries = {
  /** «Mascota, propietario, DUI, teléfono o nº de expediente». The caller decides `enabled`. */
  search: (q: string) =>
    queryOptions({
      queryKey: arrivalKeys.search(q),
      queryFn: ({ signal }) => api.post<SearchResult>(API_ROUTES.arrivalSearch, { q }, { signal }),
      staleTime: SEARCH_STALE_MS,
    }),
  /** «¿Ya está registrado?»: people with exactly this phone and/or DUI (canonical values, or ''). */
  ownerLookup: (owner: { phone: string; dui: string }) =>
    queryOptions({
      queryKey: arrivalKeys.ownerLookup(owner),
      queryFn: ({ signal }) =>
        api.post<OwnerLookupResult>(
          API_ROUTES.arrivalsOwnerLookup,
          { phone: owner.phone || undefined, dui: owner.dui || undefined },
          { signal },
        ),
      staleTime: OWNER_LOOKUP_STALE_MS,
    }),
}
