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
  return error.code ? ERROR_COPY[error.code] : NETWORK_COPY.unknown
}
