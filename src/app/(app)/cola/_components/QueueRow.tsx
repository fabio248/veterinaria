import { ActionRowButton, ActionRowNumber, Badge, Icon } from '@/components/ui'
import { QueueStatus, VisitReason } from '@/generated/prisma/enums'
import { VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { queueCopy as copy } from '@/i18n/es/queue'
import type { QueueEntryView } from '@/modules/queue/schema/queue.schema'

import styles from './queue-row.module.scss'

type QueueRowProps = {
  entry: QueueEntryView
  /** Minutes since arrival (waiting) or since the start (in consultation); null hides it. */
  minutes: number | null
  selected: boolean
  onSelect: () => void
}

/**
 * One queue entry: turn tile, pet and file number, owner, then status badges (emergency with
 * icon and text, called, «2.ª vez hoy», wait) and the visit reasons. The accessible name stays
 * «Turno N, Mascota»; the rest is visible detail.
 */
export function QueueRow({ entry, minutes, selected, onSelect }: QueueRowProps) {
  const reasons = entry.reasons
    .filter((reason) => reason !== VisitReason.EMERGENCY)
    .map((reason) => VISIT_REASON_LABEL[reason])
    .join(', ')
  const owner = [entry.owner.displayName, entry.broughtBy ? copy.broughtBy(entry.broughtBy.displayName) : null]
    .filter(Boolean)
    .join(' · ')

  return (
    <li className={styles['queue-row']}>
      <ActionRowButton
        onClick={onSelect}
        data-entry-id={entry.id}
        aria-pressed={selected}
        aria-label={copy.openEntry(entry.turnNumber, entry.patient.name)}
        accent={entry.isEmergency ? 'alert' : 'none'}
        leading={
          <ActionRowNumber value={entry.turnNumber} label={copy.turn} tone={entry.isEmergency ? 'alert' : 'neutral'} />
        }
        label={entry.patient.name}
        labelMeta={entry.patient.fileNumber}
        description={
          <span className={styles['queue-row__details']}>
            <span className={styles['queue-row__owner']}>{owner}</span>
            <span className={styles['queue-row__badges']}>
              {entry.isEmergency ? (
                <Badge tone="error" icon="warning">
                  {copy.badgeEmergency}
                </Badge>
              ) : null}
              {entry.status === QueueStatus.CALLED ? (
                <Badge tone="info" icon="speaker">
                  {copy.badgeCalled}
                </Badge>
              ) : null}
              {entry.status === QueueStatus.IN_CONSULTATION && entry.attendingBy ? (
                <Badge>{copy.attendingBadge(entry.attendingBy.displayName)}</Badge>
              ) : null}
              {entry.timesToday > 1 ? <Badge>{copy.badgeTimesToday(entry.timesToday)}</Badge> : null}
              {minutes !== null ? (
                <Badge icon="clock" className={styles['queue-row__wait']}>
                  {copy.wait(minutes)}
                </Badge>
              ) : null}
              {reasons ? <span className={styles['queue-row__reasons']}>{reasons}</span> : null}
            </span>
            {entry.note ? <span className={styles['queue-row__note']}>«{entry.note}»</span> : null}
          </span>
        }
        trailing={<Icon name="chevron-right" className={styles['queue-row__chevron']} />}
      />
    </li>
  )
}
