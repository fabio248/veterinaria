import {
  ActionRowList,
  ActionRowNumber,
  ActionRowStatic,
  Alert,
  AlertLink,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  IconButtonLink,
  InlineMessage,
  CardSkeleton,
  ListSkeleton,
  Skeleton,
  SkeletonRegion,
  StatGroup,
} from '@/components/ui'
import { QueueStatus } from '@/generated/prisma/enums'
import { arrivalTodayCopy as copy, TODAY_STATUS_LABEL } from '@/i18n/es/arrival'
import { formatShortDate, formatTime } from '@/i18n/es/format'
import { queueCopy } from '@/i18n/es/queue'
import { ROUTES } from '@/lib/routes'
import type { TodayArrival, TodaySummary } from '@/modules/arrival/schema/today.schema'
import { WAITING_LIST_STATUSES } from '@/modules/queue/constants'

import styles from './today-dashboard.module.scss'

const STATUS_TONE = {
  [QueueStatus.WAITING]: 'neutral',
  [QueueStatus.CALLED]: 'info',
  [QueueStatus.IN_CONSULTATION]: 'info',
  [QueueStatus.DONE]: 'success',
  [QueueStatus.NO_SHOW]: 'neutral',
  [QueueStatus.CANCELLED]: 'neutral',
} as const satisfies Record<QueueStatus, 'neutral' | 'info' | 'success'>

/** An emergency is flagged while it still waits; once attended its status says the rest. */
function isWaitingEmergency(arrival: TodayArrival) {
  return arrival.isEmergency && WAITING_LIST_STATUSES.includes(arrival.status)
}

/**
 * Not a link: the ticket screen is only for right after registering (it offers «Deshacer»), and
 * the queue can't open one entry from a URL. «Ver cola» above the list goes to the queue.
 */
function ArrivalRow({ arrival }: { arrival: TodayArrival }) {
  const emergency = isWaitingEmergency(arrival)
  return (
    <ActionRowStatic
      leading={<ActionRowNumber value={arrival.turnNumber} label={copy.turn} tone={emergency ? 'alert' : 'neutral'} />}
      label={arrival.patient.name}
      labelMeta={arrival.patient.fileNumber}
      description={`${arrival.patient.ownerName} · ${formatTime(arrival.arrivedAt)}`}
      trailing={
        emergency ? (
          <Badge tone="error" icon="warning">
            {copy.emergency}
          </Badge>
        ) : (
          <Badge tone={STATUS_TONE[arrival.status]} icon={arrival.status === QueueStatus.DONE ? 'check' : undefined}>
            {TODAY_STATUS_LABEL[arrival.status]}
          </Badge>
        )
      }
    />
  )
}

/**
 * «Today» at a glance under the arrival search while the box is empty: emergencies waiting,
 * counts, today's arrivals, patients to re-queue in one tap and, for users who can read
 * consultations, drafts left open from earlier days. Operational data only.
 */
export function TodayDashboard({ summary }: { summary: TodaySummary }) {
  const { emergencies, counts, arrivals, recentlyAttended, openConsultations } = summary
  const hiddenArrivals = summary.arrivalsTotal - arrivals.length
  const openCount = openConsultations?.count ?? 0

  return (
    <div className={styles['today-dashboard']}>
      {emergencies.count > 0 ? (
        <AlertLink
          href={ROUTES.queue}
          tone="error"
          icon="warning"
          title={copy.emergencies(emergencies.count)}
          className={styles['today-dashboard__emergency']}
        >
          {emergencies.oldest
            ? copy.emergencyDetail(
                emergencies.oldest.petName,
                emergencies.oldest.turnNumber,
                formatTime(emergencies.oldest.arrivedAt),
              )
            : null}
        </AlertLink>
      ) : null}

      <Card
        as="section"
        aria-labelledby="today-stats-title"
        className={styles['today-dashboard__stats']}
      >
        <StatGroup
          title={copy.statsTitle}
          titleId="today-stats-title"
          stats={[
            { label: copy.waiting, value: counts.waiting },
            { label: copy.inAttention, value: counts.inAttention },
            { label: copy.attended, value: counts.attended },
          ]}
          footer={
            <>
              <Icon name="clock" />
              {summary.longestWaitMinutes === null ? (
                <span>{copy.nobodyWaiting}</span>
              ) : (
                <span>
                  {copy.longestWait} <strong>{queueCopy.wait(summary.longestWaitMinutes)}</strong>
                </span>
              )}
            </>
          }
        />
      </Card>

      <section aria-labelledby="today-arrivals-title" className={styles['today-dashboard__arrivals']}>
        <CardHeader
          title={copy.arrivalsTitle}
          titleId="today-arrivals-title"
          level={2}
          actions={
            arrivals.length > 0 ? (
              <ButtonLink href={ROUTES.queue} variant="text" size="sm">
                {copy.viewQueue}
              </ButtonLink>
            ) : null
          }
        />
        {arrivals.length > 0 ? (
          <>
            <ActionRowList>
              {arrivals.map((arrival) => (
                <ArrivalRow key={arrival.entryId} arrival={arrival} />
              ))}
            </ActionRowList>
            {hiddenArrivals > 0 ? <p className={styles['today-dashboard__more']}>{copy.moreInQueue(hiddenArrivals)}</p> : null}
          </>
        ) : (
          <EmptyState
            icon="arrival"
            level={3}
            title={copy.emptyTitle}
            description={copy.emptyDescription(summary.nextTurnNumber)}
          />
        )}
      </section>

      {recentlyAttended.length > 0 ? (
        <section aria-labelledby="today-recent-title" className={styles['today-dashboard__recent']}>
          <CardHeader title={copy.recentTitle} titleId="today-recent-title" description={copy.recentDescription} />
          <ActionRowList>
            {recentlyAttended.map((patient) => (
              <ActionRowStatic
                key={patient.id}
                label={patient.name}
                labelMeta={patient.fileNumber}
                description={`${patient.ownerName} · ${formatShortDate(patient.lastVisitAt, new Date(summary.generatedAt))}`}
                trailing={
                  <IconButtonLink
                    href={ROUTES.arrivalPatient(patient.id)}
                    icon="plus"
                    variant="tint"
                    label={copy.addToQueue(patient.name)}
                  />
                }
              />
            ))}
          </ActionRowList>
        </section>
      ) : null}

      {openConsultations && openCount > 0 ? (
        <div className={styles['today-dashboard__open']}>
          {openConsultations.consultationId ? (
            <AlertLink href={ROUTES.clinical.detail(openConsultations.consultationId)} tone="warning" icon="clock" title={copy.openConsultations(openCount)} />
          ) : (
            <Alert tone="warning" icon="clock" title={copy.openConsultations(openCount)} />
          )}
        </div>
      ) : null}
    </div>
  )
}

/** The dashboard, or a quiet notice when the summary failed to load. The search works either way. */
export function TodaySection({ summary }: { summary: TodaySummary | null }) {
  if (!summary) {
    return (
      <InlineMessage tone="neutral" icon="info" className={styles['today-dashboard__unavailable']}>
        {copy.loadFailed}
      </InlineMessage>
    )
  }
  return <TodayDashboard summary={summary} />
}

/** While the summary streams in: the dashboard's own grid, so nothing moves when it arrives. */
export function TodaySectionSkeleton() {
  return (
    <SkeletonRegion label={copy.loading}>
      <div className={styles['today-dashboard']}>
        <CardSkeleton lines={3} layout="tiles" className={styles['today-dashboard__stats']} />
        <div aria-hidden="true" className={styles['today-dashboard__arrivals']}>
          <Skeleton shape="text" width={160} height={20} />
          <ListSkeleton rows={3} media="tile" />
        </div>
      </div>
    </SkeletonRegion>
  )
}
