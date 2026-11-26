'use client'

import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { useQueueHref } from '@/hooks/useQueueHref'
import { errorMessage } from '@/i18n/es/errors'
import { recordCopy as copy } from '@/i18n/es/queue'
import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import { QUEUE_ACTION, type QueueAction, type QueueActionResult } from '@/modules/queue/schema/queue.schema'

import styles from './record-actions.module.scss'

type RecordActionsProps = {
  /** The queue entry being attended, when opened from «Iniciar atención». */
  entryId: string | null
  isInConsultation: boolean
  /** A waiting entry for this patient (preview mode): offer to start it. */
  openEntry: { id: string; turnNumber: number } | null
}

export function RecordActions({ entryId, isInConsultation, openEntry }: RecordActionsProps) {
  const router = useRouter()
  const queueHref = useQueueHref()
  const action = useMutation({
    mutationFn: ({ id, action: next }: { id: string; action: QueueAction }) =>
      api.post<QueueActionResult>(API_ROUTES.queueEntryAction(id, next), {}),
    onSuccess: (result, { action: next }) => {
      if (next === QUEUE_ACTION.START && result.href) router.replace(result.href)
      else router.push(queueHref)
    },
  })
  const pendingAction = action.isPending ? action.variables?.action : null

  return (
    <div className={styles['record-actions']}>
      {action.isError ? (
        <p role="alert" className={styles['record-actions__error']}>
          {errorMessage(action.error)}
        </p>
      ) : null}
      {entryId && isInConsultation ? (
        <>
          <button
            type="button"
            disabled={action.isPending}
            onClick={() => action.mutate({ id: entryId, action: QUEUE_ACTION.FINISH })}
            className={`${styles['record-actions__button']} ${styles['record-actions__button--primary']}`}
          >
            {pendingAction === QUEUE_ACTION.FINISH ? copy.finishing : copy.finish}
          </button>
          <button
            type="button"
            disabled={action.isPending}
            onClick={() => action.mutate({ id: entryId, action: QUEUE_ACTION.RELEASE })}
            className={styles['record-actions__button']}
          >
            {pendingAction === QUEUE_ACTION.RELEASE ? copy.releasing : copy.release}
          </button>
        </>
      ) : null}
      {!entryId && openEntry ? (
        <button
          type="button"
          disabled={action.isPending}
          onClick={() => action.mutate({ id: openEntry.id, action: QUEUE_ACTION.START })}
          className={`${styles['record-actions__button']} ${styles['record-actions__button--primary']}`}
        >
          {copy.startFromQueue(openEntry.turnNumber)}
        </button>
      ) : null}
      <Link href={queueHref} className={styles['record-actions__link']}>
        {copy.backToQueue}
      </Link>
    </div>
  )
}
