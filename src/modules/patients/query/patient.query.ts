import { queryOptions } from '@tanstack/react-query'

import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import type { FileNumberAvailability } from '@/modules/patients/service/patient.service'

export const patientKeys = {
  all: ['patients'] as const,
  fileNumbers: () => [...patientKeys.all, 'file-number'] as const,
  nextFileNumber: () => [...patientKeys.fileNumbers(), 'next'] as const,
  fileNumberAvailability: (value: string) => [...patientKeys.fileNumbers(), 'availability', value] as const,
}

export const patientQueries = {
  /** The number the next new patient gets. Always refetched on mount: another desk may have used it. */
  nextFileNumber: () =>
    queryOptions({
      queryKey: patientKeys.nextFileNumber(),
      queryFn: ({ signal }) => api.get<{ suggested: string }>(API_ROUTES.nextFileNumber, { signal }),
      staleTime: 0,
    }),
  /** Whether a typed file number is free (canonical value). */
  fileNumberAvailability: (value: string) =>
    queryOptions({
      queryKey: patientKeys.fileNumberAvailability(value),
      queryFn: ({ signal }) => api.get<FileNumberAvailability>(API_ROUTES.fileNumberAvailability(value), { signal }),
      staleTime: 0,
    }),
}
