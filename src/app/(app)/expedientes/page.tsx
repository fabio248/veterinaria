import type { Metadata } from 'next'

import { recordSearchCopy } from '@/i18n/es/arrival'
import { requirePagePermission } from '@/lib/auth/authorize'

import { ArrivalSearch } from '../llegada/_components/ArrivalSearch'

export const metadata: Metadata = {
  title: recordSearchCopy.title,
}

/**
 * «Expedientes»: the arrival search, to open a patient's expediente (history and «Última
 * consulta») in two clicks. Selecting a pet goes straight to /pacientes/[id]; no arrival actions.
 */
export default async function RecordsPage() {
  await requirePagePermission('patients:read')
  return <ArrivalSearch mode="records" />
}
