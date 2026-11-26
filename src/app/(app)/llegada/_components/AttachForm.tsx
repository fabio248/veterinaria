'use client'

import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { SpeciesIcon } from '@/components/SpeciesIcon'
import type { PatientSex, PatientSpecies, QueueStatus } from '@/generated/prisma/enums'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useRequestKey } from '@/hooks/useRequestKey'
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning'
import { arrivalSearchCopy, attachCopy as copy, newPatientCopy } from '@/i18n/es/arrival'
import { TODAY_ENTRY_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formCopy } from '@/i18n/es/form'
import { formatTime } from '@/i18n/es/format'
import { ERROR_CODE } from '@/lib/errors'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { keepFocus } from '@/lib/dom/keep-focus'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import type { EnqueueRequest } from '@/modules/arrival/schema/arrival.schema'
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

  const mutation = useMutation({
    mutationFn: (body: EnqueueRequest) => api.post<ArrivalResult>(API_ROUTES.arrivals, body),
    onSuccess: (result) => {
      requestKey.clear()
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
  const dirty = JSON.stringify(fields) !== JSON.stringify(EMPTY_VISIT_FIELDS)
  useUnsavedChangesWarning(dirty && !mutation.isSuccess ? formCopy.leavePrompt : null)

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

  return (
    <form className={styles['attach-form']} onSubmit={submit} noValidate data-unsaved-changes-scope="">
      <Link href={ROUTES.arrival} className={styles['attach-form__back']}>
        {copy.back}
      </Link>
      <h1 className={styles['attach-form__title']}>{copy.title}</h1>

      <div className={styles['attach-form__patient']}>
        <span className={styles['attach-form__icon']}>
          <SpeciesIcon species={patient.species} label={patient.speciesOther ?? undefined} />
        </span>
        <span className={styles['attach-form__identity']}>
          <span className={styles['attach-form__name']}>
            {patient.name} <span className={styles['attach-form__file-number']}>· {patient.fileNumber}</span>
          </span>
          <span className={styles['attach-form__owner']}>
            {[owner.displayName, owner.phoneMasked].filter(Boolean).join(' · ')}
          </span>
        </span>
      </div>

      {duplicates.length > 0 ? (
        <div role="status" className={styles['attach-form__warning']}>
          <p className={styles['attach-form__warning-title']}>{copy.alreadyQueued(patient.name)}</p>
          {duplicates.map((entry) => (
            <p key={entry.id}>
              {entry.arrivedAt
                ? copy.queuedSince(entry.turnNumber, formatTime(entry.arrivedAt))
                : arrivalSearchCopy.todayEntry(TODAY_ENTRY_LABEL[entry.status], entry.turnNumber)}
            </p>
          ))}
        </div>
      ) : null}

      <TodayVisitFields
        sex={patient.sex}
        ownerName={owner.displayName}
        companions={companions}
        value={fields}
        errors={errors}
        onChange={setFields}
      />

      <div className={styles['attach-form__footer']}>
        {showError ? (
          <p role="alert" className={styles['attach-form__error']}>
            {errorMessage(mutation.error)}
          </p>
        ) : null}
        {mutation.isPaused ? <p className={styles['attach-form__status']}>{formCopy.pending}</p> : null}
        {isSlow && !mutation.isPaused ? <p className={styles['attach-form__status']}>{formCopy.slow}</p> : null}
        <button
          type="submit"
          disabled={mutation.isPending}
          onPointerDown={keepFocus}
          className={styles['attach-form__submit']}
        >
          {mutation.isPending ? copy.submitting : duplicates.length > 0 ? copy.submitAgain : copy.submit}
        </button>
      </div>
    </form>
  )
}
