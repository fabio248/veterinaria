import {
  CardSkeleton,
  FormSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  Skeleton,
  SkeletonRegion,
} from '@/components/ui'
import { loadingCopy } from '@/i18n/es/loading'

import attachStyles from './attach-form.module.scss'
import newPatientStyles from './new-patient-form.module.scss'
import searchStyles from './arrival-search.module.scss'
import ticketStyles from './ticket.module.scss'
import { TodaySectionSkeleton } from './TodayDashboard'

/** «Registrar llegada»: title, the search bar and the day's dashboard. */
export function ArrivalPageSkeleton() {
  return (
    <SkeletonRegion label={loadingCopy.arrival}>
      <div className={`${searchStyles['arrival-search']} ${searchStyles['arrival-search--with-dashboard']}`}>
        <div aria-hidden="true" className={searchStyles['arrival-search__intro']}>
          <div className={searchStyles['arrival-search__heading']}>
            <Skeleton shape="title" width={240} height={32} />
            <Skeleton shape="text" width={200} />
          </div>
        </div>
        <Skeleton height={56} />
        <TodaySectionSkeleton />
      </div>
    </SkeletonRegion>
  )
}

/** «Registrar nuevo paciente»: back link and the form's first fields. */
export function NewPatientSkeleton() {
  return (
    <SkeletonRegion label={loadingCopy.newPatient}>
      <div className={newPatientStyles['new-patient-form']}>
        <PageHeaderSkeleton back description={false} />
        <FormSkeleton fields={5} />
      </div>
    </SkeletonRegion>
  )
}

/** «Agregar a la cola»: the patient card, who brings it, and the visit's fields. */
export function AttachSkeleton() {
  return (
    <SkeletonRegion label={loadingCopy.attach}>
      <div className={attachStyles['attach-form']}>
        <PageHeaderSkeleton description={false} />
        <CardSkeleton header={false} lines={2} layout="text" />
        <ListSkeleton rows={2} media="circle" trailing={false} />
        <FormSkeleton fields={2} card={false} />
      </div>
    </SkeletonRegion>
  )
}

/** The turn ticket: status banner, the big turn number and the actions. */
export function TicketSkeleton() {
  return (
    <SkeletonRegion label={loadingCopy.ticket}>
      <div aria-hidden="true" className={ticketStyles.ticket}>
        <Skeleton height={56} />
        <Skeleton height={280} />
        <Skeleton height={48} />
      </div>
    </SkeletonRegion>
  )
}
