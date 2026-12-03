'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { SpeciesIcon } from '@/components/SpeciesIcon'
import { Alert, Button, Card, IconButtonLink, InlineMessage } from '@/components/ui'
import type { PatientSex, PatientSpecies, QueueStatus } from '@/generated/prisma/enums'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useRequestKey } from '@/hooks/useRequestKey'
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning'
import { arrivalSearchCopy, attachCopy as copy, newPatientCopy } from '@/i18n/es/arrival'
import { SPECIES_LABEL, TODAY_ENTRY_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formCopy } from '@/i18n/es/form'
import { formatAge, formatTime } from '@/i18n/es/format'
import { ERROR_CODE } from '@/lib/errors'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { keepFocus } from '@/lib/dom/keep-focus'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { clinicToday } from '@/lib/time/clinic-date'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import type { EnqueueRequest } from '@/modules/arrival/schema/arrival.schema'
import { ageInMonths } from '@/modules/patients/age'
import { queueKeys } from '@/modules/queue/query/queue.query'
import type { ArrivalResult } from '@/modules/queue/schema/queue.schema'

import styles from './attach-form.module.scss'
import { clearArrivalSearch } from './handoff'
import {
  EMPTY_VISIT_FIELDS,
  TodayVisitFields,
  toBroughtBy,
  validateVisitFields,
  type VisitFieldsErrors,
} from './TodayVisitFields'

const SLOW_AFTER_MS = 4_000

type ActiveEntry = { id: string; turnNumber: number; status: QueueStatus; arrivedAt?: string }

type AttachFormProps = {
  patient: {
    id: string
    name: string
    fileNumber: string
    species: PatientSpecies
    speciesOther: string | null
    sex: PatientSex
    breed: string | null
    /** `YYYY-MM-DD`. */
    birthDate: string | null
    birthDateEstimated: boolean
  }
  owner: { displayName: string; phoneMasked: string | null }
  companions: { id: string; displayName: string }[]
  activeEntries: ActiveEntry[]
}

export function AttachForm({ patient, owner, companions, activeEntries }: AttachFormProps) {
  const router = useRouter()
  // Reused on every retry, double tap and reload of the same request: the server never enqueues twice.
  const requestKey = useRequestKey(`attach:${patient.id}`)
  const [fields, setFields] = useState(EMPTY_VISIT_FIELDS)
  const [errors, setErrors] = useState<VisitFieldsErrors>({})
  const [duplicates, setDuplicates] = useState<ActiveEntry[]>(activeEntries)

  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (body: EnqueueRequest) => api.post<ArrivalResult>(API_ROUTES.arrivals, body),
    onSuccess: (result) => {
      requestKey.clear()
      // A new turn: the queue and searches (which show «en la cola») changed.
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
      // Registered: «Siguiente llegada» starts with an empty search.
      clearArrivalSearch()
      router.replace(ROUTES.arrivalTicket(result.entry.id))
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === ERROR_CODE.DUPLICATE_ACTIVE) {
        setDuplicates((error.details?.entries as ActiveEntry[] | undefined) ?? [])
      }
    },
  })
  const isSlow = useElapsedFlag(mutation.isPending, SLOW_AFTER_MS)
  // Typed data is lost on leaving: ask first (until the save succeeds and we move to the ticket).
  const unsaved = JSON.stringify(fields) !== JSON.stringify(EMPTY_VISIT_FIELDS) && !mutation.isSuccess
  useUnsavedChangesWarning(unsaved, unsaved ? formCopy.leavePrompt : null)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors = validateVisitFields(fields, newPatientCopy.phoneInvalid)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    const request = {
      patientId: patient.id,
      broughtBy: toBroughtBy(fields),
      isEmergency: fields.isEmergency,
      reasons: fields.reasons,
      note: fields.note.trim() || undefined,
      allowDuplicate: duplicates.length > 0,
    }
    mutation.mutate({ ...request, clientRequestId: requestKey.keyFor(JSON.stringify(request)) })
  }

  const showError =
    mutation.isError &&
    !(mutation.error instanceof ApiRequestError && mutation.error.code === ERROR_CODE.DUPLICATE_ACTIVE)
  const details = [
    patient.speciesOther ?? SPECIES_LABEL[patient.species],
    patient.breed,
    patient.birthDate ? formatAge(ageInMonths(patient.birthDate, clinicToday()), patient.birthDateEstimated) : null,
  ].filter(Boolean)

  return (
    <form className={styles['attach-form']} onSubmit={submit} noValidate data-unsaved-changes-scope="">
      <header className={styles['attach-form__header']}>
        <IconButtonLink href={ROUTES.arrival} icon="arrow-left" label={copy.back} />
        <h1 className={styles['attach-form__title']}>{copy.title}</h1>
      </header>

      <Card padding="sm" className={styles['attach-form__patient']}>
        {/* The species is written under the name; the icon only illustrates it. */}
        <span className={styles['attach-form__icon']} aria-hidden="true">
          <SpeciesIcon species={patient.species} label={patient.speciesOther ?? undefined} />
        </span>
        <span className={styles['attach-form__identity']}>
          <span className={styles['attach-form__name']}>
            {patient.name} <span className={styles['attach-form__file-number']}>{patient.fileNumber}</span>
          </span>
          <span className={styles['attach-form__details']}>{details.join(' · ')}</span>
        </span>
      </Card>

      {duplicates.length > 0 ? (
        <Alert tone="warning" role="status" title={copy.alreadyQueued(patient.name)}>
          {duplicates.map((entry) => (
            <p key={entry.id}>
              {entry.arrivedAt
                ? copy.queuedSince(entry.turnNumber, formatTime(entry.arrivedAt))
                : arrivalSearchCopy.todayEntry(TODAY_ENTRY_LABEL[entry.status], entry.turnNumber)}
            </p>
          ))}
        </Alert>
      ) : null}

      <TodayVisitFields
        sex={patient.sex}
        ownerName={owner.displayName}
        ownerPhoneMasked={owner.phoneMasked}
        companions={companions}
        value={fields}
        errors={errors}
        onChange={setFields}
      />

      <div className={styles['attach-form__footer']}>
        {showError ? (
          <InlineMessage tone="error" role="alert">
            {errorMessage(mutation.error)}
          </InlineMessage>
        ) : null}
        {mutation.isPaused ? <InlineMessage tone="warning">{formCopy.pending}</InlineMessage> : null}
        {isSlow && !mutation.isPaused ? <InlineMessage tone="warning">{formCopy.slow}</InlineMessage> : null}
        <Button
          type="submit"
          size="lg"
          loading={mutation.isPending}
          onPointerDown={keepFocus}
          className={styles['attach-form__submit']}
        >
          {mutation.isPending ? copy.submitting : duplicates.length > 0 ? copy.submitAgain : copy.submit}
        </Button>
      </div>
    </form>
  )
}
