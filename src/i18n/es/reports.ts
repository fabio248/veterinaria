/** PDF reports (src/modules/reports): the documents' text and the download buttons. */

export const reportCommonCopy = {
  generated: (when: string, by: string) => `Generado el ${when} por ${by}`,
  page: (page: number, total: number) => `Página ${page} de ${total}`,
  notRecorded: 'Sin registrar',
  none: '—',
  yes: 'Sí',
  no: 'No',
  confidential: 'Documento confidencial de uso clínico.',
} as const

export const reportButtonCopy = {
  generating: 'Generando PDF…',
  failed: 'No se pudo generar el PDF.',
  retry: 'Reintentar',
  patientRecord: 'Descargar expediente (PDF)',
  consultation: 'Imprimir consulta',
  auditLog: 'Descargar PDF',
  dailyQueue: 'Resumen del día (PDF)',
} as const

export const patientReportCopy = {
  title: 'Expediente del paciente',
  fileName: (fileNumber: string) => `expediente-${fileNumber}.pdf`,
  patient: 'Paciente',
  name: 'Nombre',
  fileNumber: 'N.º de expediente',
  species: 'Especie',
  breed: 'Raza',
  sex: 'Sexo',
  age: 'Edad',
  birthDate: 'Fecha de nacimiento',
  birthDateEstimated: (date: string) => `${date} (estimada)`,
  registered: 'Registrado el',
  owner: 'Propietario',
  ownerName: 'Nombre',
  phone: 'Teléfono',
  profile: 'Datos adicionales del paciente',
  profileEmpty: 'Sin datos adicionales registrados.',
  retired: 'Campos retirados del formulario',
  retiredNote: 'Se registraron con una versión anterior del formulario. Se conservan como estaban.',
  history: 'Historial clínico',
  historyCount: (count: number) => (count === 1 ? '1 consulta' : `${count} consultas`),
  historyEmpty: 'El paciente no tiene consultas registradas.',
  historyHidden: 'El historial clínico no se incluye: tu usuario no tiene permiso para ver consultas.',
  historyCapped: (shown: number) => `Se incluyen las ${shown} consultas más recientes.`,
} as const

export const consultationReportCopy = {
  title: 'Consulta clínica',
  fileName: (fileNumber: string | null, date: string) => `consulta-${fileNumber ?? 'paciente'}-${date}.pdf`,
  heading: (date: string) => `Consulta del ${date}`,
  status: 'Estado',
  attendedAt: 'Fecha de atención',
  closedAt: 'Fecha de cierre',
  veterinarian: 'Veterinario responsable',
  reasons: 'Motivo de la visita',
  closedNote: 'Consulta cerrada: solo lectura.',
  draftNote: 'Borrador: la consulta aún no está cerrada y puede completarse.',
  vitals: 'Signos vitales',
  mucousMembranes: 'Mucosas',
  dehydration: 'Deshidratación',
  preventive: 'Aplicaciones y seguimiento',
  soap: 'Motivo y notas SOAP',
  exam: 'Examen físico por sistemas',
  examCount: (recorded: number, total: number) => `${recorded} de ${total} sistemas registrados`,
  examEmpty: 'No se registró examen físico por sistemas.',
  examUnrecorded: (systems: string) => `Sin registrar: ${systems}.`,
  examAdditional: '(sistema adicional)',
  examAbnormal: 'Anormal',
  fields: 'Otros datos de la consulta',
  legacy: 'Datos clínicos adicionales (formato anterior)',
  signature: 'Firma y sello del médico veterinario responsable',
  noPatient: 'Datos del paciente no incluidos (tu usuario no tiene permiso para verlos).',
} as const

export const auditReportCopy = {
  title: 'Bitácora',
  subtitle: 'Registro de cambios. Horas en hora de El Salvador.',
  fileName: (date: string) => `bitacora-${date}.pdf`,
  filters: 'Filtros',
  noFilters: 'Sin filtros: todos los registros.',
  actor: 'Usuario',
  entityType: 'Registro',
  entityId: 'ID del registro',
  from: 'Desde',
  to: 'Hasta',
  sort: 'Orden',
  sortLabel: (key: 'createdAt' | 'action' | 'entityType', direction: 'asc' | 'desc') =>
    key === 'createdAt'
      ? direction === 'desc'
        ? 'Fecha, más recientes primero'
        : 'Fecha, más antiguos primero'
      : `${key === 'action' ? 'Acción' : 'Registro'}, ${direction === 'asc' ? 'de la A a la Z' : 'de la Z a la A'}`,
  count: (count: number) => (count === 1 ? '1 registro' : `${count} registros`),
  capped: (shown: number) => `Se incluyen los primeros ${shown} registros; acota las fechas para ver el resto.`,
  empty: 'No hay registros con estos filtros.',
  when: 'Fecha y hora',
  action: 'Acción',
  record: 'Registro',
  system: 'Sistema / sin sesión',
  field: 'Campo',
  before: 'Antes',
  after: 'Después',
  noChanges: 'Sin cambios de campos.',
  ip: (ip: string) => `IP: ${ip}`,
} as const

export const dailyQueueReportCopy = {
  title: 'Atenciones del día',
  fileName: (date: string) => `atenciones-${date}.pdf`,
  day: (date: string) => `Día: ${date}`,
  total: 'Turnos del día',
  turn: 'Turno',
  arrived: 'Llegada',
  patient: 'Paciente',
  owner: 'Propietario',
  reasons: 'Motivos',
  attendedBy: 'Atendió',
  emergency: 'Emergencia',
  previousDays: 'Abiertos de días anteriores',
  empty: 'Sin turnos.',
} as const
