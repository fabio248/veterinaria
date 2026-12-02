'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'

import { Alert, Button, ButtonLink } from '@/components/ui'
import { QueueStatus } from '@/generated/prisma/enums'
import { errorMessage } from '@/i18n/es/errors'
import { recordCopy as copy } from '@/i18n/es/queue'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { QUEUE_ACTION, type QueueAction } from '@/modules/queue/constants'
import type { QueueActionResult } from '@/modules/queue/schema/queue.schema'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import { queueKeys } from '@/modules/queue/query/queue.query'

import styles from './record-actions.module.scss'

type RecordActionsProps = {
  /**
   * The queue entry of the visit on screen: the open consultation, or one finished today.
   * null in preview mode.
   */
  entry: {
    id: string
    status: QueueStatus
    attendingBy: { id: string; name: string } | null
    /** Belongs to today's queue: «Reabrir atención» is same-day only. */
    isToday: boolean
  } | null
  viewer: { id: string; canSupervise: boolean }
  /** A waiting entry for this patient: offer to start it. */
  openEntry: { id: string; turnNumber: number } | null
  /**
   * «Nueva consulta» or «Continuar borrador» for the attendance on screen, decided on the server
   * (consultations:write, today's draft). null when not offered.
   */
  consultation?: { href: string; label: string; icon: 'plus' | 'edit' } | null
}

/** Actions after which the expediente reloads in place instead of going back to the queue. */
const STAYS_ON_RECORD: ReadonlySet<QueueAction> = new Set([QUEUE_ACTION.START, QUEUE_ACTION.TAKE_OVER, QUEUE_ACTION.REOPEN])

export function RecordActions({ entry, viewer, openEntry, consultation = null }: RecordActionsProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const action = useMutation({
    mutationFn: ({ id, action: next }: { id: string; action: QueueAction }) =>
      api.post<QueueActionResult>(API_ROUTES.queueEntryAction(id, next), {}),
    // Start, finish, take over, reopen: the queue and the searches that show its state change.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
    },
    onSuccess: (result, { action: next }) => {
      if (!STAYS_ON_RECORD.has(next)) {
        router.push(ROUTES.queue)
        return
      }
      if (result.href) router.replace(result.href)
      // Same URL after a take-over: re-read who is attending.
      router.refresh()
    },
  })
  const pendingAction = action.isPending ? action.variables?.action : null

  const inConsultation = entry?.status === QueueStatus.IN_CONSULTATION
  const attendsIt = inConsultation && (entry.attendingBy?.id === viewer.id || viewer.canSupervise)
  const canTakeOver = inConsultation && entry.attendingBy?.id !== viewer.id
  const canReopen = entry?.status === QueueStatus.DONE && entry.isToday
  const canStart = openEntry && !inConsultation

  // The way back to the queue is the page header's back link.
  if (!attendsIt && !canTakeOver && !canReopen && !canStart && !action.isError) return null

  const button = (next: QueueAction, id: string, label: string, busyLabel: string, variant?: 'secondary' | 'ghost') => (
    <Button
      size={variant ? undefined : 'lg'}
      variant={variant}
      disabled={action.isPending}
      aria-busy={pendingAction === next || undefined}
      onClick={() => action.mutate({ id, action: next })}
    >
      {pendingAction === next ? busyLabel : label}
    </Button>
  )

  return (
    <div className={styles['record-actions']}>
      {action.isError ? (
        <Alert tone="error" role="alert" className={styles['record-actions__error']}>
          {errorMessage(action.error)}
        </Alert>
      ) : null}
      {entry && inConsultation && !attendsIt && entry.attendingBy ? (
        <p className={styles['record-actions__note']}>{copy.attendingOther(entry.attendingBy.name)}</p>
      ) : null}
      {entry && attendsIt ? (
        <>
          {consultation ? (
            <ButtonLink href={consultation.href} size="lg" iconStart={consultation.icon}>
              {consultation.label}
            </ButtonLink>
          ) : null}
          {/* The clinical record is the main action while it is offered; finishing comes after it. */}
          {button(QUEUE_ACTION.FINISH, entry.id, copy.finish, copy.finishing, consultation ? 'secondary' : undefined)}
          {button(QUEUE_ACTION.RELEASE, entry.id, copy.release, copy.releasing, 'secondary')}
        </>
      ) : null}
      {entry && canTakeOver
        ? button(QUEUE_ACTION.TAKE_OVER, entry.id, copy.takeOver, copy.takingOver, attendsIt ? 'ghost' : undefined)
        : null}
      {entry && canReopen ? (
        <>
          {button(QUEUE_ACTION.REOPEN, entry.id, copy.reopen, copy.reopening, 'secondary')}
          <p className={styles['record-actions__note']}>{copy.reopenHint}</p>
        </>
      ) : null}
      {canStart ? button(QUEUE_ACTION.START, openEntry.id, copy.startFromQueue(openEntry.turnNumber), copy.startFromQueue(openEntry.turnNumber)) : null}
    </div>
  )
}
