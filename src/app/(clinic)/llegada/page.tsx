import type { Metadata } from 'next'

import { arrivalSearchCopy } from '@/i18n/es/arrival'
import { requirePageUser } from '@/lib/auth/current-user'

import { ArrivalSearch } from './_components/ArrivalSearch'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

export default async function ArrivalPage() {
  await requirePageUser()
  return <ArrivalSearch />
}
