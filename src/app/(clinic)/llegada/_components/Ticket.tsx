'use client'

import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'

import { QueueStatus } from '@/generated/prisma/enums'
import { ticketCopy as copy } from '@/i18n/es/arrival'
import { errorMessage } from '@/i18n/es/errors'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { QUEUE_ACTION, type QueueAction, type QueueEntryView } from '@/modules/queue/schema/queue.schema'

import styles from './ticket.module.scss'

/** S4 «Turno asignado»: the number to say out loud, plus undo/restore while on this screen. */
export function Ticket({ initialEntry }: { initialEntry: QueueEntryView }) {
  const [entry, setEntry] = useState(initialEntry)
  const [lastAction, setLastAction] = useState<QueueAction | null>(null)

  const action = useMutation({
    mutationFn: (next: QueueAction) =>
      api.post<{ entry: QueueEntryView }>(API_ROUTES.queueEntryAction(entry.id, next), {}),
    onSuccess: (result, next) => {
      setEntry({ ...result.entry, patient: { ...result.entry.patient, isNew: entry.patient.isNew } })
      setLastAction(next)
    },
  })

  const cancelled = entry.status === QueueStatus.CANCELLED

  return (
    <section className={styles.ticket}>
      <div className={`${styles['ticket__card']} ${cancelled ? styles['ticket__card--cancelled'] : ''}`}>
        <p className={styles['ticket__pet']}>{cancelled ? copy.cancelled(entry.turnNumber) : copy.inQueue(entry.patient.name)}</p>
        <p className={styles['ticket__label']}>{copy.turn}</p>
        <p className={styles['ticket__number']} aria-hidden="true">
          {entry.turnNumber}
        </p>
        {cancelled ? null : (
          <p className={styles['ticket__tell']} role="status">
            {copy.tellPerson(entry.turnNumber)}
          </p>
        )}
        <p className={styles['ticket__meta']}>{copy.fileNumber(entry.patient.fileNumber, entry.patient.isNew)}</p>
        {entry.broughtBy ? <p className={styles['ticket__meta']}>{copy.broughtBy(entry.broughtBy.displayName)}</p> : null}
        {entry.isEmergency && !cancelled ? <p className={styles['ticket__emergency']}>{copy.emergency}</p> : null}
      </div>

      {lastAction === QUEUE_ACTION.RESTORE && !cancelled ? (
        <p role="status" className={styles['ticket__toast']}>
          {copy.restored(entry.turnNumber)}
        </p>
      ) : null}
      {action.isError ? (
        <p role="alert" className={styles['ticket__error']}>
          {errorMessage(action.error)}
        </p>
      ) : null}

      <div className={styles['ticket__actions']}>
        <Link href={ROUTES.arrival} className={styles['ticket__primary']}>
          {copy.nextArrival}
        </Link>
        <Link href={ROUTES.queue} className={styles['ticket__secondary']}>
          {copy.viewQueue}
        </Link>
        {cancelled ? (
          <button
            type="button"
            disabled={action.isPending}
            onClick={() => action.mutate(QUEUE_ACTION.RESTORE)}
            className={styles['ticket__secondary']}
          >
            {action.isPending ? copy.restoring : copy.restore}
          </button>
        ) : entry.status === QueueStatus.WAITING ? (
          <button
            type="button"
            disabled={action.isPending}
            onClick={() => action.mutate(QUEUE_ACTION.CANCEL)}
            className={styles['ticket__link']}
          >
            {action.isPending ? copy.undoing : copy.undo}
          </button>
        ) : null}
      </div>
    </section>
  )
}
