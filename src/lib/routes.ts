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
  arrivalTicket: (entryId: string) => `/llegada/turno/${encodeURIComponent(entryId)}`,
  queue: '/cola',
} as const

/** API routes (English: code, never shown to users). */
export const API_ROUTES = {
  arrivalSearch: '/api/arrival/search',
  arrivals: '/api/arrivals',
  arrivalsNewPatient: '/api/arrivals/new-patient',
  nextFileNumber: '/api/patients/next-file-number',
  fileNumberAvailability: (value: string) =>
    `/api/patients/file-number-availability?value=${encodeURIComponent(value)}`,
  queueEntryAction: (entryId: string, action: string) =>
    `/api/queue/entries/${encodeURIComponent(entryId)}/${action}`,
} as const
