import type { Metadata } from 'next'

import { arrivalSearchCopy } from '@/i18n/es/arrival'
import { requirePagePermission } from '@/lib/auth/authorize'

import { ArrivalSearch } from './_components/ArrivalSearch'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

export default async function ArrivalPage() {
  await requirePagePermission('queue:manage')
  return <ArrivalSearch />
}
