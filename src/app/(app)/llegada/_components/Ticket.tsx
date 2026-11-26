'use client'

import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'

import { QueueStatus } from '@/generated/prisma/enums'
import { deleteCopy, ticketCopy as copy } from '@/i18n/es/arrival'
import { useQueueHref } from '@/hooks/useQueueHref'
import { errorMessage } from '@/i18n/es/errors'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { QUEUE_ACTION, type QueueEntryView } from '@/modules/queue/schema/queue.schema'

import styles from './ticket.module.scss'

const STEP = {
  IDLE: 'idle',
  /** New patient: «Solo quitar de la cola» or «Eliminar el paciente». */
  CHOOSE: 'choose',
  CANCELLED: 'cancelled',
  PATIENT_DELETED: 'patientDeleted',
  RESTORED: 'restored',
} as const

type Step = (typeof STEP)[keyof typeof STEP]

const COMMAND = {
  CANCEL: 'cancel',
  RESTORE_ENTRY: 'restoreEntry',
  DELETE_PATIENT: 'deletePatient',
  RESTORE_PATIENT: 'restorePatient',
} as const

type Command = (typeof COMMAND)[keyof typeof COMMAND]

/** S4 «Turno asignado»: the number to say out loud, plus undo while on this screen. */
export function Ticket({ initialEntry }: { initialEntry: QueueEntryView }) {
  const [entry, setEntry] = useState(initialEntry)
  const queueHref = useQueueHref()
  const [step, setStep] = useState<Step>(initialEntry.status === QueueStatus.CANCELLED ? STEP.CANCELLED : STEP.IDLE)
  const { patient } = entry

  const command = useMutation({
    mutationFn: async (next: Command) => {
      switch (next) {
        case COMMAND.CANCEL:
          return api.post<{ entry: QueueEntryView }>(API_ROUTES.queueEntryAction(entry.id, QUEUE_ACTION.CANCEL), {})
        case COMMAND.RESTORE_ENTRY:
          return api.post<{ entry: QueueEntryView }>(API_ROUTES.queueEntryAction(entry.id, QUEUE_ACTION.RESTORE), {})
        case COMMAND.DELETE_PATIENT:
          await api.delete(API_ROUTES.patient(patient.id))
          return null
        case COMMAND.RESTORE_PATIENT:
          await api.post(API_ROUTES.patientRestore(patient.id), {})
          return null
      }
    },
    onSuccess: (result, next) => {
      if (result) setEntry({ ...result.entry, patient: { ...result.entry.patient, isNew: patient.isNew } })
      switch (next) {
        case COMMAND.CANCEL:
          setStep(STEP.CANCELLED)
          break
        case COMMAND.RESTORE_ENTRY:
        case COMMAND.RESTORE_PATIENT:
          setEntry((current) => ({ ...current, status: QueueStatus.WAITING, cancelReason: null }))
          setStep(STEP.RESTORED)
          break
        case COMMAND.DELETE_PATIENT:
          setEntry((current) => ({ ...current, status: QueueStatus.CANCELLED }))
          setStep(STEP.PATIENT_DELETED)
          break
      }
    },
  })

  const cancelled = entry.status === QueueStatus.CANCELLED
  const busy = command.isPending
  const canDeletePatient = patient.isNew && patient.canDelete

  return (
    <section className={styles.ticket}>
      <div className={`${styles['ticket__card']} ${cancelled ? styles['ticket__card--cancelled'] : ''}`}>
        <p className={styles['ticket__pet']}>
          {step === STEP.PATIENT_DELETED
            ? deleteCopy.deleted(patient.name)
            : cancelled
              ? copy.cancelled(entry.turnNumber)
              : copy.inQueue(patient.name)}
        </p>
        <p className={styles['ticket__label']}>{copy.turn}</p>
        <p className={styles['ticket__number']} aria-hidden="true">
          {entry.turnNumber}
        </p>
        {cancelled ? null : (
          <p className={styles['ticket__tell']} role="status">
            {copy.tellPerson(entry.turnNumber)}
          </p>
        )}
        <p className={styles['ticket__meta']}>{copy.fileNumber(patient.fileNumber, patient.isNew)}</p>
        {entry.broughtBy ? <p className={styles['ticket__meta']}>{copy.broughtBy(entry.broughtBy.displayName)}</p> : null}
        {entry.isEmergency && !cancelled ? <p className={styles['ticket__emergency']}>{copy.emergency}</p> : null}
      </div>

      {step === STEP.RESTORED ? (
        <p role="status" className={styles['ticket__toast']}>
          {copy.restored(entry.turnNumber)}
        </p>
      ) : null}
      {command.isError ? (
        <p role="alert" className={styles['ticket__error']}>
          {errorMessage(command.error)}
        </p>
      ) : null}

      {step === STEP.CHOOSE ? (
        <div className={styles['ticket__choice']} role="group" aria-labelledby="undo-choice">
          <p id="undo-choice" className={styles['ticket__choice-title']}>
            {deleteCopy.undoChoice}
          </p>
          <button type="button" disabled={busy} onClick={() => command.mutate(COMMAND.CANCEL)} className={styles['ticket__secondary']}>
            {deleteCopy.onlyQueue}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => command.mutate(COMMAND.DELETE_PATIENT)}
            className={`${styles['ticket__secondary']} ${styles['ticket__secondary--ghost']}`}
          >
            {busy ? deleteCopy.deleting : deleteCopy.deletePatient}
          </button>
          <p className={styles['ticket__hint']}>{deleteCopy.confirmBody(patient.fileNumber)}</p>
          <button type="button" disabled={busy} onClick={() => setStep(STEP.IDLE)} className={styles['ticket__link']}>
            {deleteCopy.back}
          </button>
        </div>
      ) : (
        <div className={styles['ticket__actions']}>
          <Link href={ROUTES.arrival} className={styles['ticket__primary']}>
            {copy.nextArrival}
          </Link>
          <Link href={queueHref} className={styles['ticket__secondary']}>
            {copy.viewQueue}
          </Link>
          {step === STEP.PATIENT_DELETED ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => command.mutate(COMMAND.RESTORE_PATIENT)}
              className={styles['ticket__secondary']}
            >
              {busy ? deleteCopy.restoring : deleteCopy.undo}
            </button>
          ) : cancelled ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => command.mutate(COMMAND.RESTORE_ENTRY)}
              className={styles['ticket__secondary']}
            >
              {busy ? copy.restoring : copy.restore}
            </button>
          ) : entry.status === QueueStatus.WAITING ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => (canDeletePatient ? setStep(STEP.CHOOSE) : command.mutate(COMMAND.CANCEL))}
              className={styles['ticket__link']}
            >
              {busy ? copy.undoing : copy.undo}
            </button>
          ) : null}
        </div>
      )}
    </section>
  )
}
