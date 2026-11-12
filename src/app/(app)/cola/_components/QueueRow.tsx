import { SpeciesIcon } from '@/components/SpeciesIcon'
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

export function QueueRow({ entry, minutes, selected, onSelect }: QueueRowProps) {
  const details = [
    entry.reasons
      .filter((reason) => reason !== VisitReason.EMERGENCY)
      .map((reason) => VISIT_REASON_LABEL[reason]).join(', '),
    entry.broughtBy ? copy.broughtBy(entry.broughtBy.displayName) : null,
  ].filter(Boolean)

  return (
    <li className={styles['queue-row']}>
      <button
        type="button"
        onClick={onSelect}
        data-entry-id={entry.id}
        aria-pressed={selected}
        aria-label={copy.openEntry(entry.turnNumber, entry.patient.name)}
        className={`${styles['queue-row__button']} ${entry.isEmergency ? styles['queue-row__button--emergency'] : ''}`}
      >
        <span className={styles['queue-row__turn']}>
          <span className={styles['queue-row__turn-label']}>{copy.turn}</span>
          {entry.turnNumber}
        </span>
        <span className={styles['queue-row__icon']}>
          <SpeciesIcon species={entry.patient.species} label={entry.patient.speciesOther ?? undefined} />
        </span>
        <span className={styles['queue-row__body']}>
          <span className={styles['queue-row__line-main']}>
            <span className={styles['queue-row__name']}>{entry.patient.name}</span>
            {minutes !== null ? <span className={styles['queue-row__wait']}>{copy.wait(minutes)}</span> : null}
          </span>
          <span className={styles['queue-row__owner']}>{entry.owner.displayName}</span>
          {entry.isEmergency || entry.status === QueueStatus.CALLED || entry.timesToday > 1 ? (
            <span className={styles['queue-row__badges']}>
              {entry.isEmergency ? (
                <span className={`${styles['queue-row__badge']} ${styles['queue-row__badge--emergency']}`}>
                  ⚠ {copy.badgeEmergency}
                </span>
              ) : null}
              {entry.status === QueueStatus.CALLED ? (
                <span className={`${styles['queue-row__badge']} ${styles['queue-row__badge--called']}`}>
                  {copy.badgeCalled}
                </span>
              ) : null}
              {entry.timesToday > 1 ? (
                <span className={styles['queue-row__badge']}>{copy.badgeTimesToday(entry.timesToday)}</span>
              ) : null}
            </span>
          ) : null}
          {details.length > 0 ? <span className={styles['queue-row__details']}>{details.join(' · ')}</span> : null}
          {entry.note ? <span className={styles['queue-row__note']}>«{entry.note}»</span> : null}
        </span>
      </button>
    </li>
  )
}
