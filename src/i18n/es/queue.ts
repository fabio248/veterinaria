import { QUEUE_ACTION, type QueueAction } from '@/modules/queue/constants'

export const QUEUE_VIEW = {
  WAITING: 'en-espera',
  IN_CONSULTATION: 'en-atencion',
  NO_SHOW: 'no-se-presentaron',
  DONE: 'atendidos',
  CANCELLED: 'cancelados',
} as const

export type QueueView = (typeof QUEUE_VIEW)[keyof typeof QUEUE_VIEW]

export const QUEUE_VIEW_LABEL = {
  [QUEUE_VIEW.WAITING]: 'En espera',
  [QUEUE_VIEW.IN_CONSULTATION]: 'En atención',
  [QUEUE_VIEW.NO_SHOW]: 'No se presentaron',
  [QUEUE_VIEW.DONE]: 'Atendidos',
  [QUEUE_VIEW.CANCELLED]: 'Cancelados',
} satisfies Record<QueueView, string>

export const QUEUE_VIEW_EMPTY = {
  [QUEUE_VIEW.WAITING]: 'No hay pacientes en espera.',
  [QUEUE_VIEW.IN_CONSULTATION]: 'Nadie está en atención ahora.',
  [QUEUE_VIEW.NO_SHOW]: 'Nadie ha faltado hoy.',
  [QUEUE_VIEW.DONE]: 'Aún no hay pacientes atendidos hoy.',
  [QUEUE_VIEW.CANCELLED]: 'No hay turnos cancelados hoy.',
} satisfies Record<QueueView, string>

const queueCallNextDetail = (turn: number, pet: string, isEmergency: boolean) =>
  `Turno ${turn} · ${pet}${isEmergency ? ' · Emergencia' : ''}`

export const queueCopy = {
  title: 'Cola de hoy',
  updatedAgo: (seconds: number) => (seconds < 5 ? 'Actualizado ahora' : `Actualizado hace ${seconds} s`),
  staleSince: (time: string) => `Sin actualizar desde las ${time}`,
  refresh: 'Actualizar',
  offline: (time: string) => `Sin conexión. La cola puede no estar al día (${time}).`,
  needSignal: 'Necesitas señal para cambiar la cola.',
  loadFailed: 'No pudimos cargar la cola.',
  retry: 'Reintentar',
  viewsLabel: 'Estado de la cola',
  moreViews: 'Además:',
  secondaryView: (label: string, count: number) => `${label} (${count})`,
  emptyDay: 'Aún no hay nadie en la cola.',
  registerArrival: 'Registrar llegada',
  allDone: (done: number) => `No hay pacientes en espera. ${done} atendidos hoy.`,
  groupEmergency: (count: number) => `Emergencias (${count})`,
  groupWaiting: (count: number) => `En espera (${count})`,
  groupInConsultation: (count: number) => `En atención (${count})`,
  groupDone: (count: number) => `Atendidos (${count})`,
  openFromPreviousDays: (count: number) => `Atenciones abiertas de días anteriores (${count})`,
  turn: 'Turno',
  turnShort: (turn: number) => `Turno ${turn}`,
  badgeEmergency: 'Emergencia',
  badgeCalled: 'Llamado',
  badgeTimesToday: (times: number) => `${times}.ª vez hoy`,
  broughtBy: (name: string) => `trae: ${name}`,
  attendingBadge: (name: string) => `Atiende: ${name}`,
  wait: (minutes: number) =>
    minutes < 1 ? 'recién' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`,
  callNextTitle: 'Llamar siguiente',
  callNextDetail: (turn: number, pet: string, isEmergency = false) => queueCallNextDetail(turn, pet, isEmergency),
  callNext: (turn: number, pet: string, isEmergency = false) =>
    `Llamar siguiente: ${queueCallNextDetail(turn, pet, isEmergency)}`,
  callNextEmpty: 'No hay pacientes en espera',
  callNextEmptyLabel: 'Llamar siguiente: no hay pacientes en espera',
  calling: 'Llamando…',
  headChanged: (turn: number, pet: string) => `La cola cambió. Siguiente ahora: Turno ${turn} · ${pet}`,
  callInstead: (pet: string) => `Llamar a ${pet}`,
  cancel: 'Cancelar',
  close: 'Cerrar',
  openEntry: (turn: number, pet: string) => `Turno ${turn}, ${pet}`,
} as const

export const entryDetailCopy = {
  calledHeading: 'Llamando',
  fileNumber: (value: string) => `Expediente ${value}`,
  registeredAt: (time: string) => `Registrado a las ${time}`,
  start: 'Iniciar atención',
  starting: 'Abriendo expediente…',
  continue: 'Continuar atención',
  viewRecord: 'Ver expediente',
  call: 'Llamar',
  noAnswer: 'No responde',
  returnToQueue: 'Devolver a la cola',
  moveUp: 'Subir',
  moveDown: 'Bajar',
  moveTop: 'Pasar al frente',
  markEmergency: 'Marcar emergencia',
  unmarkEmergency: 'Quitar emergencia',
  noShow: 'No se presentó',
  finish: 'Marcar como atendido',
  takeOver: 'Tomar la consulta',
  reopen: 'Reabrir atención',
  attending: (name: string) => `Atiende: ${name}`,
  attended: (name: string) => `Lo atendió: ${name}`,
  attendingOther: (name: string) => `${name} lleva esta consulta. Tómala para continuarla o cerrarla.`,
  reinstate: 'Reintegrar',
  cancelTurn: 'Cancelar turno',
  restore: 'Restaurar',
  moveLabel: (action: string, pet: string, turn: number) => `${action} a ${pet}, turno ${turn}`,
  done: {
    [QUEUE_ACTION.CALL]: (turn: number) => `Turno ${turn} llamado.`,
    [QUEUE_ACTION.RETURN]: (turn: number) => `Turno ${turn} devuelto a la cola.`,
    [QUEUE_ACTION.NO_SHOW]: (turn: number) => `Turno ${turn}: no se presentó.`,
    [QUEUE_ACTION.REINSTATE]: (turn: number) => `Turno ${turn} reintegrado.`,
    [QUEUE_ACTION.CANCEL]: (turn: number) => `Turno ${turn} cancelado.`,
    [QUEUE_ACTION.RESTORE]: (turn: number) => `Turno ${turn} restaurado.`,
    [QUEUE_ACTION.FINISH]: (turn: number) => `Turno ${turn} atendido.`,
    [QUEUE_ACTION.RELEASE]: (turn: number) => `Turno ${turn} devuelto a la cola.`,
    [QUEUE_ACTION.START]: (turn: number) => `Turno ${turn} en atención.`,
    [QUEUE_ACTION.TAKE_OVER]: (turn: number) => `Ahora atiendes el turno ${turn}.`,
    [QUEUE_ACTION.REOPEN]: (turn: number) => `Turno ${turn} reabierto.`,
  } satisfies Record<QueueAction, (turn: number) => string>,
  moved: (pet: string, position: number) => `${pet} ahora en la posición ${position}.`,
  autoNoShow: 'No se presentó (cierre automático del día)',
} as const

export const recordCopy = {
  title: 'Expediente',
  attending: (turn: number, reasons: string, broughtBy: string | null) =>
    [`Atendiendo: turno ${turn}`, reasons, broughtBy ? `lo trae ${broughtBy}` : null].filter(Boolean).join(' · '),
  firstVisit: 'Primera visita: completa los datos del paciente cuando puedas.',
  paperHistory: (fileNumber: string) => `Primera visita en el sistema. Tiene historia en papel (expediente ${fileNumber}).`,
  preview: 'Vista previa: no has iniciado la atención.',
  attendedToday: (turn: number, name: string | null) =>
    name ? `Atendido hoy: turno ${turn}, lo atendió ${name}.` : `Atendido hoy: turno ${turn}.`,
  attendingOther: (name: string) => `${name} lleva esta consulta. Tómala para continuarla o cerrarla.`,
  takeOver: 'Tomar la consulta',
  takingOver: 'Tomando…',
  reopen: 'Reabrir atención',
  reopening: 'Reabriendo…',
  reopenHint: 'Vuelve a «En atención» a tu nombre. Solo el mismo día.',
  owner: 'Propietario',
  // Not «Datos del paciente»: the redesign already names the facts tiles so.
  profileTitle: 'Datos adicionales del paciente',
  linksLabel: 'Expediente clínico',
  clinicalHistory: 'Historial clínico',
  finish: 'Marcar como atendido',
  finishing: 'Guardando…',
  newConsultation: 'Nueva consulta',
  continueDraft: 'Continuar borrador',
  release: 'Devolver a la cola',
  releasing: 'Devolviendo…',
  backToQueue: 'Volver a la cola',
  startFromQueue: (turn: number) => `Iniciar atención (turno ${turn})`,
  notFound: 'Este paciente ya no existe o fue eliminado.',
} as const

export const fileNumberEditCopy = {
  change: 'Cambiar nº',
  label: 'Nº de expediente',
  save: 'Guardar',
  saving: 'Guardando…',
  cancel: 'Cancelar',
  saved: (value: string) => `Nº de expediente cambiado a ${value}.`,
} as const
