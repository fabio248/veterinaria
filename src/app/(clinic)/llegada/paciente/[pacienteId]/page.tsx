import type { Metadata } from 'next'

import { ComingSoon } from '@/components/ComingSoon'
import { arrivalPlaceholderCopy as copy } from '@/i18n/es/arrival'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: copy.attachTitle,
}

export default function AttachPatientPage() {
  return <ComingSoon title={copy.attachTitle} message={copy.comingSoon} backHref={ROUTES.arrival} backLabel={copy.back} />
}
