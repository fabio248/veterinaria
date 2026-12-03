/**
 * App routes. Use these constants for every redirect and link; never hardcode
 * path strings. URLs are in Spanish (user-facing); this is the only code file
 * that spells the Spanish segments.
 */
export const ROUTES = {
  home: '/',
  login: '/iniciar-sesion',
  /** Login page after a password was set through an emailed link: shows a confirmation. */
  loginAfterPasswordSet: '/iniciar-sesion?contrasena=lista',
  /** Public page an invite or reset email links to (see src/lib/auth/password-links.ts). */
  setPasswordPage: '/nueva-contrasena',
  setPassword: (token: string) => `/nueva-contrasena?token=${encodeURIComponent(token)}`,
  /** The signed-in user's own password. */
  accountPassword: '/cuenta/contrasena',
  forbidden: '/sin-acceso',
  /** User guide: the main flows step by step, for any signed-in user. */
  help: '/ayuda',
  arrival: '/llegada',
  arrivalNewPatient: (options?: { ownerId?: string }) =>
    options?.ownerId ? `/llegada/nuevo?propietario=${encodeURIComponent(options.ownerId)}` : '/llegada/nuevo',
  arrivalPatient: (patientId: string) => `/llegada/paciente/${encodeURIComponent(patientId)}`,
  arrivalTicket: (entryId: string) => `/llegada/turno/${encodeURIComponent(entryId)}`,
  queue: '/cola',
  /** «Expedientes»: find a patient and open its expediente. */
  records: '/expedientes',
  /** Shared UI component catalog (development only; see src/components/ui/README.md). */
  componentCatalog: '/componentes',
  /** Expediente; `visitId` = the consultation just started from the queue. */
  patientRecord: (patientId: string, options?: { visitId?: string }) =>
    `/pacientes/${encodeURIComponent(patientId)}${options?.visitId ? `?visita=${encodeURIComponent(options.visitId)}` : ''}`,
  admin: {
    users: '/administracion/usuarios',
    newUser: '/administracion/usuarios/nuevo',
    user: (id: string, options?: { invite?: 'sent' | 'failed' }) =>
      `/administracion/usuarios/${id}${options?.invite ? `?invitacion=${options.invite === 'sent' ? 'enviada' : 'fallida'}` : ''}`,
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
  },
  api: {
    auth: '/api/auth',
  },
} as const

/** Paths reachable without a session (prefix match). */
export const PUBLIC_PATHS: readonly string[] = [ROUTES.login, ROUTES.setPasswordPage, ROUTES.api.auth]

/** API routes (English: code, never shown to users). */
export const API_ROUTES = {
  arrivalSearch: '/api/arrival/search',
  arrivals: '/api/arrivals',
  arrivalsNewPatient: '/api/arrivals/new-patient',
  arrivalsOwnerLookup: '/api/arrivals/owner-lookup',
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
  /** PDF reports (downloads). Ids only: no names or filters in these URLs. */
  reports: {
    patientRecord: (patientId: string) => `/api/reports/patients/${encodeURIComponent(patientId)}`,
    consultation: (consultationId: string) => `/api/reports/consultations/${encodeURIComponent(consultationId)}`,
    /** POST: the bitácora filters travel in the body (the «ID del registro» filter may be an email). */
    auditLog: '/api/reports/audit-log',
    dailyQueue: '/api/reports/queue/today',
  },
} as const
