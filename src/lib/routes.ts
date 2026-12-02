/**
 * App routes. Use these constants for every redirect and link; never hardcode
 * path strings. URLs are in Spanish (user-facing); this is the only code file
 * that spells the Spanish segments.
 */
export const ROUTES = {
  home: '/',
  login: '/iniciar-sesion',
  forbidden: '/sin-acceso',
  arrival: '/llegada',
  arrivalNewPatient: (options?: { ownerId?: string }) =>
    options?.ownerId ? `/llegada/nuevo?propietario=${encodeURIComponent(options.ownerId)}` : '/llegada/nuevo',
  arrivalPatient: (patientId: string) => `/llegada/paciente/${encodeURIComponent(patientId)}`,
  arrivalTicket: (entryId: string) => `/llegada/turno/${encodeURIComponent(entryId)}`,
  queue: '/cola',
  /** Shared UI component catalog (development only; see src/components/ui/README.md). */
  componentCatalog: '/componentes',
  /** Expediente; `visitId` = the consultation just started from the queue. */
  patientRecord: (patientId: string, options?: { visitId?: string }) =>
    `/pacientes/${encodeURIComponent(patientId)}${options?.visitId ? `?visita=${encodeURIComponent(options.visitId)}` : ''}`,
  admin: {
    users: '/administracion/usuarios',
    newUser: '/administracion/usuarios/nuevo',
    user: (id: string) => `/administracion/usuarios/${id}`,
    auditLog: '/administracion/bitacora',
    /** Form builder of the dynamic expediente. */
    forms: '/administracion/formularios',
    form: (slug: string) => `/administracion/formularios/${encodeURIComponent(slug)}`,
  },
  /**
   * Clinical screens (consultations module). Everything lives under
   * /consultas, never /pacientes (patients module), so dynamic segments can't
   * clash: at /consultas/ the static `paciente` sits next to the only dynamic
   * segment ([consultationId], a UUID). Ids are encoded so a value can't add
   * path segments.
   */
  clinical: {
    history: (patientId: string) => `/consultas/paciente/${encodeURIComponent(patientId)}`,
    newDraft: (patientId: string) => `/consultas/paciente/${encodeURIComponent(patientId)}/nueva`,
    detail: (consultationId: string) => `/consultas/${encodeURIComponent(consultationId)}`,
    edit: (consultationId: string) => `/consultas/${encodeURIComponent(consultationId)}/editar`,
    /** «Iniciar atención» lands here: the visit's consultation, or a new one for that visit. */
    forVisit: (visitId: string) => `/consultas/visita/${encodeURIComponent(visitId)}`,
  },
  api: {
    auth: '/api/auth',
  },
} as const

/** Paths reachable without a session (prefix match). */
export const PUBLIC_PATHS: readonly string[] = [ROUTES.login, ROUTES.api.auth]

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
