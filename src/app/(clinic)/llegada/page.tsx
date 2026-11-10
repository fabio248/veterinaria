import type { Metadata } from 'next'

import { arrivalSearchCopy } from '@/i18n/es/arrival'

import { ArrivalSearch } from './_components/ArrivalSearch'

export const metadata: Metadata = {
  title: arrivalSearchCopy.title,
}

export default function ArrivalPage() {
  return <ArrivalSearch />
}
