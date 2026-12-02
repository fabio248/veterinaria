'use client'

import { useMutation } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'

import { Alert, Button } from '@/components/ui'

import { errorMessage } from '@/i18n/es/errors'
import { recordCopy as copy } from '@/i18n/es/queue'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { QUEUE_ACTION, type QueueAction } from '@/modules/queue/constants'
import type { QueueActionResult } from '@/modules/queue/schema/queue.schema'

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
  const action = useMutation({
    mutationFn: ({ id, action: next }: { id: string; action: QueueAction }) =>
      api.post<QueueActionResult>(API_ROUTES.queueEntryAction(id, next), {}),
    onSuccess: (result, { action: next }) => {
      if (next === QUEUE_ACTION.START && result.href) router.replace(result.href)
      else router.push(ROUTES.queue)
    },
  })
  const pendingAction = action.isPending ? action.variables?.action : null

  // The way back to the queue is the page header's back link.
  if (!(entryId && isInConsultation) && !(!entryId && openEntry) && !action.isError) return null

  return (
    <div className={styles['record-actions']}>
      {action.isError ? (
        <Alert tone="error" role="alert" className={styles['record-actions__error']}>
          {errorMessage(action.error)}
        </Alert>
      ) : null}
      {entryId && isInConsultation ? (
        <>
          <Button
            size="lg"
            disabled={action.isPending}
            aria-busy={pendingAction === QUEUE_ACTION.FINISH || undefined}
            onClick={() => action.mutate({ id: entryId, action: QUEUE_ACTION.FINISH })}
          >
            {pendingAction === QUEUE_ACTION.FINISH ? copy.finishing : copy.finish}
          </Button>
          <Button
            variant="secondary"
            disabled={action.isPending}
            aria-busy={pendingAction === QUEUE_ACTION.RELEASE || undefined}
            onClick={() => action.mutate({ id: entryId, action: QUEUE_ACTION.RELEASE })}
          >
            {pendingAction === QUEUE_ACTION.RELEASE ? copy.releasing : copy.release}
          </Button>
        </>
      ) : null}
      {!entryId && openEntry ? (
        <Button
          size="lg"
          disabled={action.isPending}
          aria-busy={pendingAction === QUEUE_ACTION.START || undefined}
          onClick={() => action.mutate({ id: openEntry.id, action: QUEUE_ACTION.START })}
        >
          {copy.startFromQueue(openEntry.turnNumber)}
        </Button>
      ) : null}
    </div>
  )
}
