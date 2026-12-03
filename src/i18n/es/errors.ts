import type { ErrorCode } from '@/lib/errors'
import { API_FAILURE, ApiRequestError } from '@/lib/http/api-client'

export const ERROR_COPY = {
  VALIDATION_FAILED: 'Revisa los datos e intenta de nuevo.',
  UNAUTHENTICATED: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  FORBIDDEN: 'No tienes permiso para hacer esto.',
  NOT_FOUND: 'No encontramos lo que buscabas.',
  DUI_INVALID: 'El DUI no es válido. Revisa los números.',
  DUI_TAKEN: 'Ese DUI ya está registrado.',
  PHONE_INVALID: 'El teléfono debe tener 8 dígitos.',
  FILE_NUMBER_INVALID: 'El nº de expediente no es válido.',
  FILE_NUMBER_TAKEN: 'Ese nº de expediente ya está en uso.',
  SPECIES_OTHER_REQUIRED: 'Escribe la especie.',
  PATIENT_DELETED: 'Este paciente fue eliminado.',
  DUPLICATE_ACTIVE: 'Este paciente ya está en la cola de hoy.',
  IDEMPOTENCY_KEY_REUSED: 'Algo salió mal al reenviar. Vuelve a intentarlo desde la búsqueda.',
  INVALID_TRANSITION: 'Este turno cambió desde otro teléfono. Revisa la cola.',
  NOT_TODAY: 'Este turno es de otro día y ya no se puede cambiar.',
  QUEUE_EMPTY: 'No hay pacientes en espera.',
  QUEUE_HEAD_CHANGED: 'La cola cambió desde otro teléfono.',
  QUEUE_ORDER_CHANGED: 'Alguien más cambió la cola. La actualizamos.',
  TAKEN_BY_OTHER: 'Otra persona ya tomó este turno. Revisa la cola.',
  POSSIBLE_DUPLICATE_PERSON: 'Ese teléfono ya está registrado.',
  POSSIBLE_DUPLICATE_PATIENT: 'Parece que este paciente ya está registrado.',
  PATIENT_HAS_VISITS: 'Este paciente ya tiene consultas; no se puede eliminar.',
  CONSULTATION_INCOMPLETE: 'Antes de marcarlo como atendido, completa la consulta.',
  CONSULTATION_NOT_CLOSED: 'Solo se pueden imprimir consultas cerradas. Cierra la consulta primero.',
} satisfies Record<ErrorCode, string>

export const NETWORK_COPY = {
  offline: 'Sin conexión. Revisa la señal e intenta de nuevo.',
  timeout: 'La conexión tardó demasiado. Intenta de nuevo.',
  unknown: 'Algo salió mal. Intenta de nuevo.',
} as const

/** Spanish message for any error thrown by the API client. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) return NETWORK_COPY.unknown
  if (error.failure === API_FAILURE.NETWORK) return NETWORK_COPY.offline
  if (error.failure === API_FAILURE.TIMEOUT) return NETWORK_COPY.timeout
  if (error.code === 'CONSULTATION_INCOMPLETE') {
    const labels = missingFieldLabels(error)
    if (labels.length > 0) return `${ERROR_COPY.CONSULTATION_INCOMPLETE} Falta: ${labels.join(', ')}.`
  }
  return error.code ? ERROR_COPY[error.code] : NETWORK_COPY.unknown
}

/** The blank required fields a CONSULTATION_INCOMPLETE answer lists (labels, in form order). */
export function missingFieldLabels(error: unknown): string[] {
  if (!(error instanceof ApiRequestError) || error.code !== 'CONSULTATION_INCOMPLETE') return []
  const missing = error.details?.missing
  if (!Array.isArray(missing)) return []
  return missing.flatMap((field) => (field && typeof field === 'object' && typeof field.label === 'string' ? [field.label] : []))
}
