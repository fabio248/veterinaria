'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Alert, Button, ButtonLink, Card, DescriptionList, InlineMessage, Toast, type DescriptionItem } from '@/components/ui'
import { QueueStatus } from '@/generated/prisma/enums'
import { deleteCopy, ticketCopy as copy } from '@/i18n/es/arrival'
import { VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formatList, formatTime, formatWeekdayDate } from '@/i18n/es/format'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import { patientKeys } from '@/modules/patients/query/patient.query'
import { QUEUE_ACTION } from '@/modules/queue/constants'
import { queueKeys } from '@/modules/queue/query/queue.query'
import type { QueueEntryView } from '@/modules/queue/schema/queue.schema'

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
  const [step, setStep] = useState<Step>(initialEntry.status === QueueStatus.CANCELLED ? STEP.CANCELLED : STEP.IDLE)
  const { patient } = entry

  const queryClient = useQueryClient()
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
    // Cancelling, restoring or deleting changes the queue, and the searches that show «en la cola».
    onSettled: (_result, _error, next) => {
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
      if (next === COMMAND.DELETE_PATIENT || next === COMMAND.RESTORE_PATIENT) {
        void queryClient.invalidateQueries({ queryKey: patientKeys.all })
      }
    },
  })

  const cancelled = entry.status === QueueStatus.CANCELLED
  const busy = command.isPending
  const canDeletePatient = patient.isNew && patient.canDelete

  const facts: DescriptionItem[] = [
    { key: 'patient', term: copy.patient, detail: `${patient.name} · ${copy.fileNumber(patient.fileNumber, patient.isNew)}` },
    { key: 'broughtBy', term: copy.broughtBy, detail: entry.broughtBy?.displayName ?? entry.owner.displayName },
  ]
  if (entry.reasons.length > 0) {
    facts.push({ key: 'reasons', term: copy.reasons, detail: formatList(entry.reasons.map((reason) => VISIT_REASON_LABEL[reason])) })
  }

  return (
    <section className={styles.ticket}>
      {step === STEP.PATIENT_DELETED ? (
        <Alert tone="info" title={deleteCopy.deleted(patient.name)} />
      ) : cancelled ? (
        <Alert tone="info" title={copy.cancelled(entry.turnNumber)} />
      ) : (
        <Alert tone="success" icon="check" title={copy.inQueue(patient.name)} />
      )}

      <Card padding="none" className={`${styles['ticket__card']} ${cancelled ? styles['ticket__card--cancelled'] : ''}`}>
        <div className={styles['ticket__hero']}>
          <p className={styles['ticket__label']}>{copy.turn}</p>
          {/* Said in words by «Dile a la persona: turno N» below. */}
          <p className={styles['ticket__number']} aria-hidden="true">
            {entry.turnNumber}
          </p>
          <p className={styles['ticket__arrived']}>
            {formatWeekdayDate(entry.arrivedAt)} · {copy.arrived(formatTime(entry.arrivedAt))}
          </p>
        </div>
        <DescriptionList layout="inline" items={facts} className={styles['ticket__facts']} />
      </Card>

      {entry.isEmergency && !cancelled ? (
        <InlineMessage tone="error" icon="warning" className={styles['ticket__centered']}>
          {copy.emergency}
        </InlineMessage>
      ) : null}
      {cancelled ? null : (
        <p className={styles['ticket__tell']} role="status">
          {copy.tellPerson(entry.turnNumber)}
        </p>
      )}

      {step === STEP.RESTORED ? <Toast tone="success">{copy.restored(entry.turnNumber)}</Toast> : null}
      {command.isError ? (
        <InlineMessage tone="error" role="alert">
          {errorMessage(command.error)}
        </InlineMessage>
      ) : null}

      {step === STEP.CHOOSE ? (
        <Card variant="recessed" className={styles['ticket__choice']} role="group" aria-labelledby="undo-choice">
          <p id="undo-choice" className={styles['ticket__choice-title']}>
            {deleteCopy.undoChoice}
          </p>
          <Button variant="secondary" size="lg" disabled={busy} onClick={() => command.mutate(COMMAND.CANCEL)}>
            {deleteCopy.onlyQueue}
          </Button>
          <Button variant="ghost" size="lg" disabled={busy} onClick={() => command.mutate(COMMAND.DELETE_PATIENT)}>
            {busy ? deleteCopy.deleting : deleteCopy.deletePatient}
          </Button>
          <p className={styles['ticket__hint']}>{deleteCopy.confirmBody(patient.fileNumber)}</p>
          <Button variant="text" disabled={busy} onClick={() => setStep(STEP.IDLE)} className={styles['ticket__centered']}>
            {deleteCopy.back}
          </Button>
        </Card>
      ) : (
        <div className={styles['ticket__actions']}>
          <ButtonLink href={ROUTES.arrival} size="lg" fullWidth>
            {copy.nextArrival}
          </ButtonLink>
          <ButtonLink href={ROUTES.queue} variant="secondary" size="lg" fullWidth>
            {copy.viewQueue}
          </ButtonLink>
          {step === STEP.PATIENT_DELETED ? (
            <Button variant="ghost" disabled={busy} onClick={() => command.mutate(COMMAND.RESTORE_PATIENT)}>
              {busy ? deleteCopy.restoring : deleteCopy.undo}
            </Button>
          ) : cancelled ? (
            <Button variant="ghost" disabled={busy} onClick={() => command.mutate(COMMAND.RESTORE_ENTRY)}>
              {busy ? copy.restoring : copy.restore}
            </Button>
          ) : entry.status === QueueStatus.WAITING ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => (canDeletePatient ? setStep(STEP.CHOOSE) : command.mutate(COMMAND.CANCEL))}
            >
              {busy ? copy.undoing : copy.undo}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  )
}
