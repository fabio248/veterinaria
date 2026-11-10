/**
 * Page routes. URLs are Spanish (user-facing); this is the only code file that
 * spells the Spanish segments.
 */
export const ROUTES = {
  home: '/',
  arrival: '/llegada',
  arrivalNewPatient: (options?: { ownerId?: string }) =>
    options?.ownerId ? `/llegada/nuevo?propietario=${encodeURIComponent(options.ownerId)}` : '/llegada/nuevo',
  arrivalPatient: (patientId: string) => `/llegada/paciente/${encodeURIComponent(patientId)}`,
  queue: '/cola',
} as const

/** API routes (English: code, never shown to users). */
export const API_ROUTES = {
  arrivalSearch: '/api/arrival/search',
} as const
