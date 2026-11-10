import type { Metadata } from 'next'

import { ComingSoon } from '@/components/ComingSoon'
import { arrivalPlaceholderCopy as copy } from '@/i18n/es/arrival'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: copy.newPatientTitle,
}

export default function NewPatientPage() {
  return <ComingSoon title={copy.newPatientTitle} message={copy.comingSoon} backHref={ROUTES.arrival} backLabel={copy.back} />
}
