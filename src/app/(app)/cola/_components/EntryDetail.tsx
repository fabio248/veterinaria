'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { SpeciesIcon } from '@/components/SpeciesIcon'
import { QueueStatus, VisitReason } from '@/generated/prisma/enums'
import { deleteCopy } from '@/i18n/es/arrival'
import { VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formatTime } from '@/i18n/es/format'
import { entryDetailCopy as copy, queueCopy } from '@/i18n/es/queue'
import { focusOnMount } from '@/lib/dom/focus-on-mount'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { MOVE_DIRECTION, QUEUE_ACTION, type MoveDirection, type QueueAction } from '@/modules/queue/constants'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import { patientKeys } from '@/modules/patients/query/patient.query'
import { queueKeys } from '@/modules/queue/query/queue.query'
import type { QueueActionResult, QueueEntryView } from '@/modules/queue/schema/queue.schema'

import styles from './entry-detail.module.scss'

/** The signed-in user, as far as the queue's hand-off rules care. */
export type QueueViewer = { id: string; canSupervise: boolean }

/** Actions that land on the expediente (their result carries `href`). */
const OPENS_RECORD: ReadonlySet<QueueAction> = new Set([QUEUE_ACTION.START, QUEUE_ACTION.TAKE_OVER, QUEUE_ACTION.REOPEN])

type EntryDetailProps = {
  entry: QueueEntryView
  viewer: QueueViewer
  /** Neighbours in the same group (emergency / regular), for Subir / Bajar. */
  previous: QueueEntryView | null
  next: QueueEntryView | null
  online: boolean
  onClose: () => void
  /** Result line for the live region («Turno 12 reintegrado.»). */
  onDone: (message: string) => void
  /** The patient was deleted as registered by mistake (the board offers «Deshacer»). */
  onPatientDeleted: (patient: { id: string; name: string }) => void
  /** For `aria-labelledby` when the detail is a modal dialog. */
  headingId: string
}

/**
 * Ref callback for the delete confirmation, which opens at the bottom of a long sheet:
 * bring it into view and focus its first button.
 */
function revealConfirmation(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: 'nearest' })
  element?.querySelector('button')?.focus()
}

type Command =
  | { kind: 'action'; action: QueueAction }
  | { kind: 'move'; direction: MoveDirection; expectedNeighborId?: string }
  | { kind: 'emergency'; isEmergency: boolean }
  | { kind: 'deletePatient' }

export function EntryDetail({
  entry,
  viewer,
  previous,
  next,
  online,
  onClose,
  onDone,
  onPatientDeleted,
  headingId,
}: EntryDetailProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const router = useRouter()
  const queryClient = useQueryClient()

  const command = useMutation({
    mutationFn: (cmd: Command) => {
      switch (cmd.kind) {
        case 'action':
          return api.post<QueueActionResult>(API_ROUTES.queueEntryAction(entry.id, cmd.action), {})
        case 'move':
          return api.post<QueueActionResult>(API_ROUTES.queueEntryMove(entry.id), {
            direction: cmd.direction,
            expectedNeighborId: cmd.expectedNeighborId,
          })
        case 'emergency':
          return api.patch<QueueActionResult>(API_ROUTES.queueEntry(entry.id), { isEmergency: cmd.isEmergency })
        case 'deletePatient':
          return api.delete<QueueActionResult>(API_ROUTES.patient(entry.patient.id))
      }
    },
    onSuccess: (result, cmd) => {
      if (cmd.kind === 'deletePatient') {
        onPatientDeleted({ id: entry.patient.id, name: entry.patient.name })
        return
      }
      if (cmd.kind === 'action' && OPENS_RECORD.has(cmd.action) && result.href) {
        router.push(result.href)
        return
      }
      if (cmd.kind === 'action') onDone(copy.done[cmd.action](entry.turnNumber))
    },
    onSettled: (_result, _error, cmd) => {
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      // Searches at reception show whether a patient is in the queue (and deleted patients drop out).
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
      if (cmd.kind === 'deletePatient') void queryClient.invalidateQueries({ queryKey: patientKeys.all })
    },
  })

  const run = (cmd: Command) => command.mutate(cmd)
  const busy = command.isPending || !online
  const isWaitingList = entry.status === QueueStatus.WAITING || entry.status === QueueStatus.CALLED
  // Finishing or putting back is for whoever attends it (or a supervisor); anyone else takes it over first.
  const attendsIt = entry.attendingBy?.id === viewer.id || viewer.canSupervise
  const isStarting = command.isPending && command.variables?.kind === 'action' && command.variables.action === QUEUE_ACTION.START

  const actionButton = (action: QueueAction, label: string, variant: 'primary' | 'secondary' | 'ghost' = 'secondary') => (
    <button
      type="button"
      disabled={busy}
      onClick={() => run({ kind: 'action', action })}
      className={`${styles['entry-detail__button']} ${styles[`entry-detail__button--${variant}`]}`}
    >
      {action === QUEUE_ACTION.START && isStarting ? copy.starting : label}
    </button>
  )

  return (
    <section className={styles['entry-detail']} aria-labelledby={headingId}>
      <header className={styles['entry-detail__header']}>
        <span className={styles['entry-detail__turn']}>
          {entry.status === QueueStatus.CALLED ? copy.calledHeading : queueCopy.turn} {entry.turnNumber}
        </span>
        <button type="button" onClick={onClose} className={styles['entry-detail__close']} aria-label={queueCopy.close}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div className={styles['entry-detail__patient']}>
        <span className={styles['entry-detail__icon']}>
          <SpeciesIcon species={entry.patient.species} label={entry.patient.speciesOther ?? undefined} />
        </span>
        <div>
          <h2 id={headingId} ref={focusOnMount} tabIndex={-1} className={styles['entry-detail__name']}>
            {entry.patient.name}
          </h2>
          <p className={styles['entry-detail__meta']}>{copy.fileNumber(entry.patient.fileNumber)}</p>
        </div>
      </div>

      <dl className={styles['entry-detail__facts']}>
        <div>
          <dt>{entry.owner.displayName}</dt>
          {entry.owner.phoneMasked ? <dd>{entry.owner.phoneMasked}</dd> : null}
        </div>
        {entry.broughtBy ? (
          <div>
            <dt>{queueCopy.broughtBy(entry.broughtBy.displayName)}</dt>
          </div>
        ) : null}
        {entry.reasons.some((reason) => reason !== VisitReason.EMERGENCY) ? (
          <div>
            <dt>{entry.reasons
      .filter((reason) => reason !== VisitReason.EMERGENCY)
      .map((reason) => VISIT_REASON_LABEL[reason]).join(', ')}</dt>
          </div>
        ) : null}
        {entry.note ? (
          <div>
            <dt className={styles['entry-detail__note']}>«{entry.note}»</dt>
          </div>
        ) : null}
        <div>
          <dd>{copy.registeredAt(formatTime(entry.arrivedAt))}</dd>
        </div>
        {entry.attendingBy && (entry.status === QueueStatus.IN_CONSULTATION || entry.status === QueueStatus.DONE) ? (
          <div>
            <dd>
              {entry.status === QueueStatus.DONE
                ? copy.attended(entry.attendingBy.displayName)
                : copy.attending(entry.attendingBy.displayName)}
            </dd>
          </div>
        ) : null}
        {entry.noShowAuto ? (
          <div>
            <dd>{copy.autoNoShow}</dd>
          </div>
        ) : null}
      </dl>

      {entry.isEmergency && isWaitingList ? (
        <p className={styles['entry-detail__emergency']}>⚠ {queueCopy.badgeEmergency}</p>
      ) : null}

      {!online ? <p className={styles['entry-detail__offline']}>{queueCopy.needSignal}</p> : null}
      {command.isError ? (
        <p role="alert" className={styles['entry-detail__error']}>
          {errorMessage(command.error)}
        </p>
      ) : null}

      <div className={styles['entry-detail__actions']}>
        {isWaitingList ? (
          <>
            {actionButton(QUEUE_ACTION.START, copy.start, 'primary')}
            {entry.status === QueueStatus.CALLED ? (
              <>
                {actionButton(QUEUE_ACTION.NO_SHOW, copy.noAnswer)}
                {actionButton(QUEUE_ACTION.RETURN, copy.returnToQueue)}
              </>
            ) : (
              actionButton(QUEUE_ACTION.CALL, copy.call)
            )}
            <Link href={ROUTES.patientRecord(entry.patient.id)} className={styles['entry-detail__link']}>
              {copy.viewRecord}
            </Link>

            <div className={styles['entry-detail__move']} role="group">
              <button
                type="button"
                disabled={busy || !previous}
                aria-label={copy.moveLabel(copy.moveUp, entry.patient.name, entry.turnNumber)}
                onClick={() => run({ kind: 'move', direction: MOVE_DIRECTION.UP, expectedNeighborId: previous?.id })}
                className={styles['entry-detail__button']}
              >
                ▲ {copy.moveUp}
              </button>
              <button
                type="button"
                disabled={busy || !next}
                aria-label={copy.moveLabel(copy.moveDown, entry.patient.name, entry.turnNumber)}
                onClick={() => run({ kind: 'move', direction: MOVE_DIRECTION.DOWN, expectedNeighborId: next?.id })}
                className={styles['entry-detail__button']}
              >
                ▼ {copy.moveDown}
              </button>
              <button
                type="button"
                disabled={busy || !previous}
                onClick={() => run({ kind: 'move', direction: MOVE_DIRECTION.TOP })}
                className={styles['entry-detail__button']}
              >
                {copy.moveTop}
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => run({ kind: 'emergency', isEmergency: !entry.isEmergency })}
              className={`${styles['entry-detail__button']} ${entry.isEmergency ? '' : styles['entry-detail__button--emergency']}`}
            >
              {entry.isEmergency ? copy.unmarkEmergency : `⚠ ${copy.markEmergency}`}
            </button>

            <hr className={styles['entry-detail__divider']} />
            {entry.status === QueueStatus.WAITING ? actionButton(QUEUE_ACTION.NO_SHOW, copy.noShow) : null}
            {actionButton(QUEUE_ACTION.CANCEL, copy.cancelTurn, 'ghost')}
            {entry.patient.canDelete ? (
              confirmingDelete ? (
                <div ref={revealConfirmation} className={styles['entry-detail__confirm']} role="group" aria-labelledby={`${headingId}-confirm`}>
                  <p id={`${headingId}-confirm`} className={styles['entry-detail__confirm-title']}>
                    {deleteCopy.confirmTitle(entry.patient.name, entry.patient.fileNumber)}
                  </p>
                  <p>{deleteCopy.confirmBody(entry.patient.fileNumber)}</p>
                  <p>{deleteCopy.confirmOwner}</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run({ kind: 'deletePatient' })}
                    className={`${styles['entry-detail__button']} ${styles['entry-detail__button--ghost']}`}
                  >
                    {command.isPending ? deleteCopy.deleting : deleteCopy.confirm}
                  </button>
                  <button type="button" onClick={() => setConfirmingDelete(false)} className={styles['entry-detail__button']}>
                    {deleteCopy.back}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(true)}
                  className={styles['entry-detail__link']}
                >
                  {deleteCopy.action}
                </button>
              )
            ) : null}
          </>
        ) : null}

        {entry.status === QueueStatus.IN_CONSULTATION && attendsIt ? (
          <>
            <Link
              href={ROUTES.patientRecord(entry.patient.id, { visitId: entry.visitId ?? undefined })}
              className={`${styles['entry-detail__button']} ${styles['entry-detail__button--primary']}`}
            >
              {copy.continue}
            </Link>
            {actionButton(QUEUE_ACTION.FINISH, copy.finish)}
            {actionButton(QUEUE_ACTION.RELEASE, copy.returnToQueue)}
            {entry.attendingBy?.id !== viewer.id ? actionButton(QUEUE_ACTION.TAKE_OVER, copy.takeOver, 'ghost') : null}
          </>
        ) : null}

        {entry.status === QueueStatus.IN_CONSULTATION && !attendsIt ? (
          <>
            {entry.attendingBy ? (
              <p className={styles['entry-detail__handoff']}>{copy.attendingOther(entry.attendingBy.displayName)}</p>
            ) : null}
            {actionButton(QUEUE_ACTION.TAKE_OVER, copy.takeOver, 'primary')}
            <Link
              href={ROUTES.patientRecord(entry.patient.id, { visitId: entry.visitId ?? undefined })}
              className={styles['entry-detail__link']}
            >
              {copy.viewRecord}
            </Link>
          </>
        ) : null}

        {entry.status === QueueStatus.DONE ? actionButton(QUEUE_ACTION.REOPEN, copy.reopen) : null}

        {entry.status === QueueStatus.NO_SHOW ? actionButton(QUEUE_ACTION.REINSTATE, copy.reinstate, 'primary') : null}
        {entry.status === QueueStatus.CANCELLED ? actionButton(QUEUE_ACTION.RESTORE, copy.restore, 'primary') : null}

        {entry.status === QueueStatus.NO_SHOW || entry.status === QueueStatus.DONE ? (
          <Link
            href={ROUTES.patientRecord(entry.patient.id, { visitId: entry.visitId ?? undefined })}
            className={styles['entry-detail__link']}
          >
            {copy.viewRecord}
          </Link>
        ) : null}
      </div>
    </section>
  )
}
