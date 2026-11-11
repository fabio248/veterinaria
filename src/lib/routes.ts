/**
 * Page routes. URLs are Spanish (user-facing); this is the only code file that
 * spells the Spanish segments.
 */
export const ROUTES = {
  home: '/',
  /** Placeholder until the auth module provides its login page. */
  signIn: '/ingresar',
  arrival: '/llegada',
  arrivalNewPatient: (options?: { ownerId?: string }) =>
    options?.ownerId ? `/llegada/nuevo?propietario=${encodeURIComponent(options.ownerId)}` : '/llegada/nuevo',
  arrivalPatient: (patientId: string) => `/llegada/paciente/${encodeURIComponent(patientId)}`,
  arrivalTicket: (entryId: string) => `/llegada/turno/${encodeURIComponent(entryId)}`,
  queue: '/cola',
  /** Expediente; `visitId` = the consultation just started from the queue. */
  patientRecord: (patientId: string, options?: { visitId?: string }) =>
    `/pacientes/${encodeURIComponent(patientId)}${options?.visitId ? `?visita=${encodeURIComponent(options.visitId)}` : ''}`,
} as const

/** API routes (English: code, never shown to users). */
export const API_ROUTES = {
  arrivalSearch: '/api/arrival/search',
  arrivals: '/api/arrivals',
  arrivalsNewPatient: '/api/arrivals/new-patient',
  nextFileNumber: '/api/patients/next-file-number',
  fileNumberAvailability: (value: string) =>
    `/api/patients/file-number-availability?value=${encodeURIComponent(value)}`,
  patient: (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}`,
  patientRestore: (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}/restore`,
  patientFileNumber: (patientId: string) => `/api/patients/${encodeURIComponent(patientId)}/file-number`,
  queue: '/api/queue',
  queueCallNext: '/api/queue/call-next',
  queueEntry: (entryId: string) => `/api/queue/entries/${encodeURIComponent(entryId)}`,
  queueEntryMove: (entryId: string) => `/api/queue/entries/${encodeURIComponent(entryId)}/move`,
  queueEntryAction: (entryId: string, action: string) =>
    `/api/queue/entries/${encodeURIComponent(entryId)}/${action}`,
} as const
