'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { useFormik, type FormikErrors } from 'formik'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { ChipGroup } from '@/components/form/ChipGroup'
import { TextField } from '@/components/form/TextField'
import { PatientSex, PatientSpecies } from '@/generated/prisma/enums'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useRequestKey } from '@/hooks/useRequestKey'
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning'
import { newPatientCopy as copy } from '@/i18n/es/arrival'
import { SEX_OPTION_LABEL, SPECIES_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formCopy } from '@/i18n/es/form'
import { ERROR_CODE } from '@/lib/errors'
import { keepFocus } from '@/lib/dom/keep-focus'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { clinicToday } from '@/lib/time/clinic-date'
import {
  BIRTH_KIND,
  type DuplicatePatientCandidate,
  type DuplicatePersonCandidate,
  type RegisterNewRequest,
} from '@/modules/arrival/schema/arrival.schema'
import { AGE_LIMITS, AGE_UNIT, type AgeUnit } from '@/modules/patients/age'
import { canonicalFileNumber, FILE_NUMBER_MAX_LENGTH, isValidFileNumber } from '@/modules/patients/file-number'
import type { FileNumberAvailability } from '@/modules/patients/service/patient.service'
import { canonicalDui } from '@/modules/people/dui'
import { canonicalPhone } from '@/modules/people/phone'
import type { ArrivalResult } from '@/modules/queue/schema/queue.schema'

import { DUPLICATE_KIND, DuplicatePanel, type DuplicateState } from './DuplicatePanel'
import { clearArrivalSearch, consumeArrivalQuery } from './handoff'
import styles from './new-patient-form.module.scss'
import {
  EMPTY_VISIT_FIELDS,
  TodayVisitFields,
  toBroughtBy,
  validateVisitFields,
  type VisitFieldsValue,
} from './TodayVisitFields'

const AVAILABILITY_DEBOUNCE_MS = 400
const SLOW_AFTER_MS = 4_000

const AGE_MODE = { APPROX: 'approx', DATE: 'date' } as const
type AgeMode = (typeof AGE_MODE)[keyof typeof AGE_MODE]

const SPECIES_OPTIONS = Object.values(PatientSpecies).map((value) => ({ value, label: SPECIES_LABEL[value] }))
const SEX_OPTIONS = Object.values(PatientSex).map((value) => ({ value, label: SEX_OPTION_LABEL[value] }))
const AGE_MODE_OPTIONS = [
  { value: AGE_MODE.APPROX, label: copy.ageApprox },
  { value: AGE_MODE.DATE, label: copy.ageDate },
]
const AGE_UNIT_OPTIONS = [
  { value: AGE_UNIT.YEARS, label: copy.years },
  { value: AGE_UNIT.MONTHS, label: copy.months },
]

type Values = {
  fileNumber: string
  petName: string
  species: PatientSpecies | ''
  speciesOther: string
  sex: PatientSex | ''
  ageMode: AgeMode
  ageAmount: string
  ageUnit: AgeUnit
  birthDate: string
  breed: string
  ownerFirstNames: string
  ownerLastNames: string
  ownerPhone: string
  ownerDui: string
  visit: VisitFieldsValue
}

type FieldErrors = Partial<Record<Exclude<keyof Values, 'visit'> | 'companionFirstNames' | 'companionPhone', string>>

const INITIAL_VALUES: Values = {
  fileNumber: '',
  petName: '',
  species: '',
  speciesOther: '',
  sex: '',
  ageMode: AGE_MODE.APPROX,
  ageAmount: '',
  ageUnit: AGE_UNIT.YEARS,
  birthDate: '',
  breed: '',
  ownerFirstNames: '',
  ownerLastNames: '',
  ownerPhone: '',
  ownerDui: '',
  visit: EMPTY_VISIT_FIELDS,
}

type LinkedOwner = { id: string; displayName: string; phoneMasked: string | null }

function toBirth(values: Values): RegisterNewRequest['patient']['birth'] {
  if (values.ageMode === AGE_MODE.DATE) {
    return values.birthDate ? { kind: BIRTH_KIND.DATE, date: values.birthDate } : undefined
  }
  if (!values.ageAmount.trim()) return undefined
  const amount = Number(values.ageAmount)
  if (amount === 0) return { kind: BIRTH_KIND.UNDER_ONE_MONTH }
  return { kind: BIRTH_KIND.APPROX, value: amount, unit: values.ageUnit }
}

export function NewPatientForm({ initialOwner }: { initialOwner: LinkedOwner | null }) {
  /** Set from «Nueva mascota para …» or by choosing an existing person in the duplicate panel. */
  const [linkedOwner, setLinkedOwner] = useState(initialOwner)
  const [duplicates, setDuplicates] = useState<DuplicateState | null>(null)
  /** One-shot: the next submit says «it's someone/something new» after seeing the duplicates. */
  const confirmNotDuplicate = useRef(false)
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  // Survives a reload: resubmitting the same registration after a lost response never creates it twice.
  const requestKey = useRequestKey('new-patient')
  /** false = keep the suggested number and let the server assign it (`fileNumber: null`). */
  const [fileNumberEdited, setFileNumberEdited] = useState(false)
  const [serverErrors, setServerErrors] = useState<FieldErrors>({})

  const suggestion = useQuery({
    queryKey: ['next-file-number'],
    queryFn: ({ signal }) => api.get<{ suggested: string }>(API_ROUTES.nextFileNumber, { signal }),
    staleTime: 0,
  })

  const mutation = useMutation({
    mutationFn: (body: RegisterNewRequest) => api.post<ArrivalResult>(API_ROUTES.arrivalsNewPatient, body),
    onSuccess: (result) => {
      requestKey.clear()
      clearArrivalSearch()
      router.replace(ROUTES.arrivalTicket(result.entry.id))
    },
    onError: (error) => {
      if (!(error instanceof ApiRequestError)) return
      const byCode: Partial<Record<string, FieldErrors>> = {
        [ERROR_CODE.FILE_NUMBER_TAKEN]: { fileNumber: copy.takenGeneric },
        [ERROR_CODE.FILE_NUMBER_INVALID]: { fileNumber: copy.takenGeneric },
        [ERROR_CODE.DUI_TAKEN]: { ownerDui: copy.duiTaken },
        [ERROR_CODE.DUI_INVALID]: { ownerDui: copy.duiInvalid },
        [ERROR_CODE.PHONE_INVALID]: { ownerPhone: copy.phoneInvalid },
        [ERROR_CODE.SPECIES_OTHER_REQUIRED]: { speciesOther: copy.speciesOtherRequired },
      }
      const details = error.details ?? {}
      if (error.code === ERROR_CODE.POSSIBLE_DUPLICATE_PERSON) {
        setDuplicates({ kind: DUPLICATE_KIND.PERSON_PHONE, candidates: details.candidates as DuplicatePersonCandidate[] })
        return
      }
      if (error.code === ERROR_CODE.POSSIBLE_DUPLICATE_PATIENT) {
        setDuplicates({ kind: DUPLICATE_KIND.PATIENT, candidates: details.candidates as DuplicatePatientCandidate[] })
        return
      }
      if (error.code === ERROR_CODE.DUI_TAKEN && details.person) {
        setDuplicates({ kind: DUPLICATE_KIND.PERSON_DUI, candidates: [details.person as DuplicatePersonCandidate] })
      }
      const fieldErrors = error.code ? byCode[error.code] : undefined
      if (fieldErrors) setServerErrors(fieldErrors)
    },
  })
  const isSlow = useElapsedFlag(mutation.isPending, SLOW_AFTER_MS)

  const formik = useFormik<Values>({
    initialValues: INITIAL_VALUES,
    validateOnChange: false,
    validateOnBlur: true,
    validate: (values) => validate(values) as FormikErrors<Values>,
    onSubmit: (values) => {
      setServerErrors({})
      setDuplicates(null)
      const request: Omit<RegisterNewRequest, 'clientRequestId'> = {
        confirmNotDuplicate: confirmNotDuplicate.current,
        owner: linkedOwner
          ? { personId: linkedOwner.id }
          : {
              newPerson: {
                firstNames: values.ownerFirstNames.trim(),
                lastNames: values.ownerLastNames.trim(),
                phone: values.ownerPhone.trim() || undefined,
                dui: values.ownerDui.trim() || undefined,
              },
            },
        patient: {
          fileNumber: fileNumberEdited ? values.fileNumber : null,
          name: values.petName.trim(),
          species: values.species as PatientSpecies,
          speciesOther: values.species === PatientSpecies.OTHER ? values.speciesOther.trim() : undefined,
          sex: values.sex as PatientSex,
          breed: values.breed.trim() || undefined,
          birth: toBirth(values),
        },
        broughtBy: toBroughtBy(values.visit),
        isEmergency: values.visit.isEmergency,
        reasons: values.visit.reasons,
        note: values.visit.note.trim() || undefined,
      }
      confirmNotDuplicate.current = false
      mutation.mutate({ ...request, clientRequestId: requestKey.keyFor(JSON.stringify(request)) })
    },
  })
  const { values, setFieldValue } = formik
  // Typed data is lost on leaving: ask first (until the save succeeds and we move to the ticket).
  useUnsavedChangesWarning(formik.dirty && !mutation.isSuccess ? formCopy.leavePrompt : null)

  // Start from what the user searched for, if it looked like a pet's name (no digits: those are
  // phones or file numbers).
  useEffect(() => {
    const query = consumeArrivalQuery()
    if (query && /\p{Letter}/u.test(query) && !/\d|@/.test(query)) {
      void setFieldValue('petName', query.trim().replace(/^\p{Letter}/u, (letter) => letter.toUpperCase()), false)
    }
  }, [setFieldValue])

  const manualNumber = fileNumberEdited ? canonicalFileNumber(values.fileNumber) : ''
  const debouncedNumber = useDebouncedValue(manualNumber, AVAILABILITY_DEBOUNCE_MS)
  const availability = useQuery({
    queryKey: ['file-number-availability', debouncedNumber],
    queryFn: ({ signal }) =>
      api.get<FileNumberAvailability>(API_ROUTES.fileNumberAvailability(debouncedNumber), { signal }),
    enabled: fileNumberEdited && isValidFileNumber(debouncedNumber),
  })

  function validate(current: Values): FieldErrors {
    const errors: FieldErrors = {}
    if (fileNumberEdited) {
      const canonical = canonicalFileNumber(current.fileNumber)
      if (!canonical) errors.fileNumber = copy.fileNumberEmpty
      else if (canonical.length > FILE_NUMBER_MAX_LENGTH) errors.fileNumber = copy.fileNumberTooLong
    }
    if (!current.petName.trim()) errors.petName = copy.petNameRequired
    if (!current.species) errors.species = copy.speciesRequired
    if (current.species === PatientSpecies.OTHER && !current.speciesOther.trim()) {
      errors.speciesOther = copy.speciesOtherRequired
    }
    if (!current.sex) errors.sex = copy.sexRequired
    if (current.ageMode === AGE_MODE.APPROX && current.ageAmount.trim()) {
      const amount = Number(current.ageAmount)
      const valid =
        Number.isInteger(amount) &&
        amount >= 0 &&
        amount <= AGE_LIMITS[current.ageUnit] &&
        (amount > 0 || current.ageUnit === AGE_UNIT.MONTHS)
      if (!valid) errors.ageAmount = copy.ageInvalid
    }
    if (current.ageMode === AGE_MODE.DATE && current.birthDate && current.birthDate > clinicToday()) {
      errors.birthDate = copy.dateInFuture
    }
    if (!linkedOwner) {
      if (!current.ownerFirstNames.trim()) errors.ownerFirstNames = copy.ownerFirstNamesRequired
      if (!current.ownerLastNames.trim()) errors.ownerLastNames = copy.ownerLastNamesRequired
      if (current.ownerPhone.trim() && !canonicalPhone(current.ownerPhone)) errors.ownerPhone = copy.phoneInvalid
      if (current.ownerDui.trim() && !canonicalDui(current.ownerDui)) errors.ownerDui = copy.duiInvalid
    }
    return { ...errors, ...validateVisitFields(current.visit, copy.phoneInvalid) }
  }

  const errors: FieldErrors = { ...(formik.errors as FieldErrors), ...serverErrors }
  const errorFor = (field: keyof FieldErrors) =>
    formik.submitCount > 0 || formik.touched[field as keyof Values] || serverErrors[field] ? errors[field] : undefined

  // After a failed submit, take the user to the first problem.
  const failedSubmits = formik.submitCount
  useEffect(() => {
    if (failedSubmits === 0 || formik.isValid) return
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [failedSubmits, formik.isValid])
  useEffect(() => {
    if (Object.keys(serverErrors).length === 0) return
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [serverErrors])

  const missingCount = formik.submitCount > 0 ? Object.keys(formik.errors).length : 0
  const takenByOther = availability.data && !availability.data.available ? availability.data : null

  let fileNumberStatus: React.ReactNode = null
  if (!fileNumberEdited) {
    fileNumberStatus = suggestion.isPending ? copy.computing : suggestion.isError ? copy.autoLater : null
  } else if (manualNumber && isValidFileNumber(manualNumber)) {
    if (availability.isFetching || manualNumber !== debouncedNumber) fileNumberStatus = copy.checking
    else if (availability.isError) fileNumberStatus = copy.checkFailed
    else if (availability.data?.available) fileNumberStatus = `✓ ${copy.available}`
  }
  const fileNumberError =
    errorFor('fileNumber') ??
    (takenByOther
      ? takenByOther.retired
        ? copy.retired
        : takenByOther.patient
          ? copy.taken(takenByOther.canonical, takenByOther.patient.name, takenByOther.patient.ownerName)
          : copy.takenGeneric
      : undefined)

  const showBanner = mutation.isError && !Object.keys(serverErrors).length && !duplicates

  return (
    <form
      ref={formRef}
      className={styles['new-patient-form']}
      onSubmit={formik.handleSubmit}
      noValidate
      data-unsaved-changes-scope=""
    >
      <header className={styles['new-patient-form__header']}>
        <Link href={ROUTES.arrival} className={styles['new-patient-form__back']}>
          {copy.cancel}
        </Link>
        <h1 className={styles['new-patient-form__title']}>{copy.title}</h1>
        <p className={styles['new-patient-form__intro']}>{copy.intro}</p>
      </header>

      {missingCount > 0 ? (
        <p role="alert" className={styles['new-patient-form__summary']}>
          {formCopy.missing(missingCount)}
        </p>
      ) : null}

      <section className={`${styles['new-patient-form__section']} ${styles['new-patient-form__section--wide']}`}>
        <h2 className={styles['new-patient-form__section-title']}>{copy.sections.fileNumber}</h2>
        <TextField
          label={copy.fileNumber}
          required
          name="fileNumber"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={40}
          value={fileNumberEdited ? values.fileNumber : (suggestion.data?.suggested ?? '')}
          placeholder={suggestion.isPending ? copy.computing : undefined}
          onChange={(event) => {
            setFileNumberEdited(true)
            setServerErrors(({ fileNumber, ...rest }) => (void fileNumber, rest))
            void setFieldValue('fileNumber', event.target.value)
          }}
          onBlur={(event) => {
            if (fileNumberEdited) void setFieldValue('fileNumber', canonicalFileNumber(event.target.value))
            formik.handleBlur(event)
          }}
          error={fileNumberError}
          hint={copy.fileNumberHint}
          trailing={
            <span className={styles['new-patient-form__file-status']}>
              {!fileNumberEdited && suggestion.data ? (
                <span className={styles['new-patient-form__badge']}>{copy.suggested}</span>
              ) : null}
              {fileNumberStatus ? <span>{fileNumberStatus}</span> : null}
              {fileNumberEdited && suggestion.data ? (
                <button
                  type="button"
                  className={styles['new-patient-form__link']}
                  onClick={() => {
                    setFileNumberEdited(false)
                    void setFieldValue('fileNumber', '')
                  }}
                >
                  {copy.useSuggested(suggestion.data.suggested)}
                </button>
              ) : null}
            </span>
          }
        />
      </section>

      <section className={styles['new-patient-form__section']}>
        <h2 className={styles['new-patient-form__section-title']}>{copy.sections.pet}</h2>
        <TextField
          label={copy.petName}
          required
          name="petName"
          // The file number is pre-filled with a suggestion; the pet's name is the first thing to type.
          autoFocus
          autoComplete="off"
          autoCapitalize="words"
          maxLength={60}
          value={values.petName}
          onChange={formik.handleChange}
          onBlur={formik.handleBlur}
          error={errorFor('petName')}
        />
        <ChipGroup
          legend={copy.species}
          name="species"
          required
          options={SPECIES_OPTIONS}
          value={values.species}
          onChange={(next) => void setFieldValue('species', next)}
          error={errorFor('species')}
        />
        {values.species === PatientSpecies.OTHER ? (
          <TextField
            label={copy.speciesOther}
            required
            name="speciesOther"
            autoComplete="off"
            maxLength={40}
            value={values.speciesOther}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            error={errorFor('speciesOther')}
          />
        ) : null}
        <ChipGroup
          legend={copy.sex}
          name="sex"
          required
          options={SEX_OPTIONS}
          value={values.sex}
          onChange={(next) => void setFieldValue('sex', next)}
          error={errorFor('sex')}
        />
        <ChipGroup
          legend={copy.age}
          name="ageMode"
          options={AGE_MODE_OPTIONS}
          value={values.ageMode}
          onChange={(next) => void setFieldValue('ageMode', next)}
        />
        {values.ageMode === AGE_MODE.APPROX ? (
          <div className={styles['new-patient-form__age']}>
            <TextField
              label={copy.ageAmount}
              name="ageAmount"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={2}
              value={values.ageAmount}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
              error={errorFor('ageAmount')}
              hint={values.ageUnit === AGE_UNIT.MONTHS ? `0 = ${copy.underOneMonth.toLowerCase()}` : undefined}
            />
            <ChipGroup
              legend={copy.ageUnit}
              name="ageUnit"
              required
              options={AGE_UNIT_OPTIONS}
              value={values.ageUnit}
              onChange={(next) => void setFieldValue('ageUnit', next)}
            />
          </div>
        ) : (
          <TextField
            label={copy.ageDate}
            name="birthDate"
            type="date"
            max={clinicToday()}
            value={values.birthDate}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            error={errorFor('birthDate')}
          />
        )}
        <TextField
          label={copy.breed}
          name="breed"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={60}
          value={values.breed}
          onChange={formik.handleChange}
          onBlur={formik.handleBlur}
        />
      </section>

      <section className={styles['new-patient-form__section']}>
        <h2 className={styles['new-patient-form__section-title']}>{copy.sections.owner}</h2>
        {linkedOwner ? (
          <div className={styles['new-patient-form__owner-card']}>
            <span>
              <span className={styles['new-patient-form__owner-label']}>{copy.ownerLinked}: </span>
              <strong>{linkedOwner.displayName}</strong>
              {linkedOwner.phoneMasked ? ` · ${linkedOwner.phoneMasked}` : null}
            </span>
            <button type="button" onClick={() => setLinkedOwner(null)} className={styles['new-patient-form__link']}>
              {copy.changeOwner}
            </button>
          </div>
        ) : (
          <>
            <TextField
              label={copy.ownerPhone}
              name="ownerPhone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={20}
              value={values.ownerPhone}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
              error={errorFor('ownerPhone')}
              hint={copy.ownerPhoneHint}
            />
            <div className={styles['new-patient-form__pair']}>
              <TextField
                label={copy.ownerFirstNames}
                required
                name="ownerFirstNames"
                autoComplete="off"
                autoCapitalize="words"
                maxLength={80}
                value={values.ownerFirstNames}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={errorFor('ownerFirstNames')}
              />
              <TextField
                label={copy.ownerLastNames}
                required
                name="ownerLastNames"
                autoComplete="off"
                autoCapitalize="words"
                maxLength={80}
                value={values.ownerLastNames}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={errorFor('ownerLastNames')}
              />
            </div>
            <TextField
              label={copy.dui}
              name="ownerDui"
              inputMode="numeric"
              autoComplete="off"
              placeholder="00000000-0"
              maxLength={12}
              value={values.ownerDui}
              onChange={(event) => {
                setServerErrors(({ ownerDui, ...rest }) => (void ownerDui, rest))
                formik.handleChange(event)
              }}
              onBlur={formik.handleBlur}
              error={errorFor('ownerDui')}
            />
          </>
        )}
      </section>

      <section className={`${styles['new-patient-form__section']} ${styles['new-patient-form__section--wide']}`}>
        <h2 className={styles['new-patient-form__section-title']}>{copy.sections.today}</h2>
        <TodayVisitFields
          sex={values.sex}
          ownerName={linkedOwner?.displayName}
          value={values.visit}
          errors={{ companionFirstNames: errorFor('companionFirstNames'), companionPhone: errorFor('companionPhone') }}
          onChange={(next) => void setFieldValue('visit', next, formik.submitCount > 0)}
        />
      </section>

      {duplicates ? (
        <DuplicatePanel
          state={duplicates}
          busy={mutation.isPending}
          onUseOwner={(person) => {
            setLinkedOwner({ id: person.id, displayName: person.displayName, phoneMasked: person.phoneMasked })
            setServerErrors({})
            setDuplicates(null)
          }}
          onConfirmNew={() => {
            confirmNotDuplicate.current = true
            void formik.submitForm()
          }}
        />
      ) : null}

      <div className={styles['new-patient-form__footer']}>
        {showBanner ? (
          <p role="alert" className={styles['new-patient-form__error']}>
            {errorMessage(mutation.error)}
          </p>
        ) : null}
        {mutation.isPaused ? <p className={styles['new-patient-form__status']}>{formCopy.pending}</p> : null}
        {isSlow && !mutation.isPaused ? <p className={styles['new-patient-form__status']}>{formCopy.slow}</p> : null}
        <button
          type="submit"
          disabled={mutation.isPending}
          onPointerDown={keepFocus}
          className={styles['new-patient-form__submit']}
        >
          {mutation.isPending ? copy.submitting : copy.submit}
        </button>
      </div>
    </form>
  )
}
