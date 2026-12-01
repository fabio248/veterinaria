import { ButtonLink } from '@/components/ui'
import { arrivalTodayCopy as copy } from '@/i18n/es/arrival'
import { ROUTES } from '@/lib/routes'

/** The idle screen's main CTA (search box empty). While typing, the search offers its own. */
export function RegisterNewPatientLink({ raised = false, className }: { raised?: boolean; className?: string }) {
  return (
    <ButtonLink href={ROUTES.arrivalNewPatient()} size="lg" iconStart="plus" raised={raised} className={className}>
      {copy.registerNew}
    </ButtonLink>
  )
}
