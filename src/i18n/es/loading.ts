/**
 * What screen readers hear while a screen's skeleton is showing (route `loading.tsx` files and
 * query pending states). Visually hidden: the skeleton itself shows that something is loading.
 */
export const loadingCopy = {
  queue: 'Cargando la cola de hoy…',
  arrival: 'Cargando la llegada…',
  newPatient: 'Preparando el registro…',
  attach: 'Cargando el paciente…',
  ticket: 'Cargando el turno…',
  patientRecord: 'Cargando el expediente…',
  users: 'Cargando usuarios…',
  user: 'Cargando el usuario…',
  newUser: 'Preparando el formulario…',
  auditLog: 'Cargando la bitácora…',
  consultation: 'Cargando consulta…',
  consultationDraft: 'Cargando borrador…',
  newConsultation: 'Preparando la consulta…',
  history: 'Cargando historial clínico…',
} as const
