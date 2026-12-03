'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormik, type FormikErrors } from 'formik'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  Choice,
  ChoiceGroup,
  Field,
  IconButtonLink,
  InlineMessage,
  Input,
  Stepper,
  type Tone,
} from '@/components/ui'
import { PatientSex, PatientSpecies } from '@/generated/prisma/enums'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useFocusRequest } from '@/hooks/useFocusRequest'
import { useRequestKey } from '@/hooks/useRequestKey'
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning'
import { newPatientCopy as copy } from '@/i18n/es/arrival'
import { SEX_OPTION_LABEL, SPECIES_LABEL } from '@/i18n/es/enums'
import { errorMessage } from '@/i18n/es/errors'
import { formCopy } from '@/i18n/es/form'
import { ERROR_CODE } from '@/lib/errors'
import { applyDigitMask } from '@/lib/dom/input-mask'
import { keepFocus } from '@/lib/dom/keep-focus'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { clinicToday } from '@/lib/time/clinic-date'
import { BIRTH_KIND } from '@/modules/arrival/constants'
import { arrivalKeys, arrivalQueries } from '@/modules/arrival/query/arrival.query'
import type {
  DuplicatePatientCandidate,
  DuplicatePersonCandidate,
  RegisterNewRequest,
} from '@/modules/arrival/schema/arrival.schema'
import { AGE_LIMITS, AGE_UNIT, type AgeUnit } from '@/modules/patients/age'
import { canonicalFileNumber, FILE_NUMBER_MAX_LENGTH, isValidFileNumber } from '@/modules/patients/file-number'
import { patientKeys, patientQueries } from '@/modules/patients/query/patient.query'
import { queueKeys } from '@/modules/queue/query/queue.query'
import { canonicalDui, formatDuiInput } from '@/modules/people/dui'
import { canonicalPhone, formatPhoneInput } from '@/modules/people/phone'
import type { ArrivalResult } from '@/modules/queue/schema/queue.schema'

import { DUPLICATE_KIND, DuplicatePanel, type DuplicateState } from './DuplicatePanel'
import { OWNER_MATCH_KIND, OwnerMatches } from './OwnerMatches'
import styles from './new-patient-form.module.scss'
import {
  EMPTY_VISIT_FIELDS,
  TodayVisitFields,
  toBroughtBy,
  validateVisitFields,
  type VisitFieldsValue,
} from './TodayVisitFields'
import { clearArrivalSearch } from './handoff'
import { useArrivalQueryPrefill } from './useArrivalQueryPrefill'

const AVAILABILITY_DEBOUNCE_MS = 400
const SLOW_AFTER_MS = 4_000
/** How long step 3 must be on screen before «Guardar» accepts a tap (longer than a double tap). */
export const SUBMIT_ARM_MS = 500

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

type ErrorField = Exclude<keyof Values, 'visit'> | 'companionFirstNames' | 'companionPhone'
type FieldErrors = Partial<Record<ErrorField, string>>

const STEP_NAMES = [copy.sections.pet, copy.sections.owner, copy.sections.today]
const LAST_STEP = STEP_NAMES.length - 1

/**
 * The validated fields of each step, in on-screen order. «Siguiente» checks only its step's
 * fields (with the same `validate` as the final submit); a failed submit or a server error opens
 * the step holding the first problem.
 */
const STEP_FIELDS: readonly (readonly ErrorField[])[] = [
  ['fileNumber', 'petName', 'species', 'speciesOther', 'sex', 'ageAmount', 'birthDate'],
  ['ownerPhone', 'ownerFirstNames', 'ownerLastNames', 'ownerDui'],
  ['companionFirstNames', 'companionPhone'],
]
const FIELD_ORDER = STEP_FIELDS.flat()

function stepOf(field: ErrorField) {
  return STEP_FIELDS.findIndex((fields) => fields.includes(field))
}

/** Where focus goes after the next render: a step's heading (step change) or a field to fix. */
type FocusTarget = { kind: 'heading'; step: number } | { kind: 'field'; field: ErrorField }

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
  const headingRefs = useRef<(HTMLHeadingElement | null)[]>([])
  const headingId = useId()
  // Survives a reload: resubmitting the same registration after a lost response never creates it twice.
  const requestKey = useRequestKey('new-patient')
  /** false = keep the suggested number and let the server assign it (`fileNumber: null`). */
  const [fileNumberEdited, setFileNumberEdited] = useState(false)
  const [serverErrors, setServerErrors] = useState<FieldErrors>({})
  /**
   * The step on screen. The others stay mounted (only hidden), so nothing typed is lost and the
   * one form still holds every field.
   */
  const [step, setStep] = useState(0)
  /** Steps whose «Siguiente» was tried: their errors show without a blur. */
  const [checkedSteps, setCheckedSteps] = useState<ReadonlySet<number>>(() => new Set())
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null)

  const goToStep = (next: number) => {
    setStep(next)
    setFocusTarget({ kind: 'heading', step: next })
  }
  const showField = (field: ErrorField) => {
    setStep(stepOf(field))
    setFocusTarget({ kind: 'field', field })
  }

  /*
   * «Siguiente: Hoy» and «Guardar» share a spot, so a double tap on step 2 would save with step
   * 3's defaults (no emergency, no reason) unseen. «Guardar» ignores taps until step 3 has been on
   * screen for SUBMIT_ARM_MS; meanwhile it doesn't take pointer events, so a test runner's
   * actionability wait (or a deliberate tap a moment later) simply lands once it's armed. It arms
   * anew each time step 3 appears.
   */
  const submitArmed = useElapsedFlag(step === LAST_STEP, SUBMIT_ARM_MS)

  const queryClient = useQueryClient()
  const suggestion = useQuery(patientQueries.nextFileNumber())

  const mutation = useMutation({
    mutationFn: (body: RegisterNewRequest) => api.post<ArrivalResult>(API_ROUTES.arrivalsNewPatient, body),
    onSuccess: (result) => {
      requestKey.clear()
      // A new patient, a new owner (maybe) and a new turn: numbers, searches and the queue changed.
      void queryClient.invalidateQueries({ queryKey: patientKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.all })
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      // Registered: «Siguiente llegada» starts with an empty search.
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
      if (!fieldErrors) return
      setServerErrors(fieldErrors)
      // Take the user to the step holding the field and focus it.
      const first = FIELD_ORDER.find((field) => fieldErrors[field])
      if (first) showField(first)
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
  const unsaved = formik.dirty && !mutation.isSuccess
  useUnsavedChangesWarning(unsaved, unsaved ? formCopy.leavePrompt : null)

  // Start from what the user searched for, if it looked like a pet's name (no digits: those are
  // phones or file numbers).
  // It becomes the form's starting point, not a change: leaving without typing anything doesn't ask.
  useArrivalQueryPrefill((petName) => formik.resetForm({ values: { ...formik.values, petName } }))

  // «¿Ya está registrado?» while typing the owner: exact phone / DUI, only for complete values.
  const lookupPhone = useDebouncedValue(linkedOwner ? '' : (canonicalPhone(values.ownerPhone) ?? ''), AVAILABILITY_DEBOUNCE_MS)
  const lookupDui = useDebouncedValue(linkedOwner ? '' : (canonicalDui(values.ownerDui) ?? ''), AVAILABILITY_DEBOUNCE_MS)
  const ownerLookup = useQuery({
    ...arrivalQueries.ownerLookup({ phone: lookupPhone, dui: lookupDui }),
    enabled: !linkedOwner && Boolean(lookupPhone || lookupDui),
  })
  // Only for what is on screen now (the debounce may lag a keystroke behind).
  const duiMatch =
    ownerLookup.data?.byDui && lookupDui === (canonicalDui(values.ownerDui) ?? '') ? ownerLookup.data.byDui : null
  const phoneMatches =
    ownerLookup.data && lookupPhone === (canonicalPhone(values.ownerPhone) ?? '')
      ? ownerLookup.data.byPhone.filter((person) => person.id !== duiMatch?.id)
      : []

  /** Link an existing person as the owner (inline match or the duplicate panel after a save). */
  const linkExistingOwner = (person: { id: string; displayName: string; phoneMasked: string | null }) => {
    setLinkedOwner({ id: person.id, displayName: person.displayName, phoneMasked: person.phoneMasked })
    setServerErrors({})
    setDuplicates(null)
    // A rejected save is resolved: drop its error so the banner doesn't linger.
    mutation.reset()
    // Show the owner step with the chosen person in place of the typed one.
    goToStep(1)
  }

  const manualNumber = fileNumberEdited ? canonicalFileNumber(values.fileNumber) : ''
  const debouncedNumber = useDebouncedValue(manualNumber, AVAILABILITY_DEBOUNCE_MS)
  const availability = useQuery({
    ...patientQueries.fileNumberAvailability(debouncedNumber),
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
  const errorFor = (field: ErrorField) =>
    formik.submitCount > 0 ||
    checkedSteps.has(stepOf(field)) ||
    formik.touched[field as keyof Values] ||
    serverErrors[field]
      ? errors[field]
      : undefined
  /** Chips don't blur: re-validate on change once their step has shown its errors. */
  const revalidateChips = formik.submitCount > 0 || checkedSteps.has(step)

  const takenByOther = availability.data && !availability.data.available ? availability.data : null

  /** «Siguiente»: the same rules as the final submit, limited to this step's fields. */
  const goNext = () => {
    const allErrors = validate(values)
    void formik.setErrors(allErrors as FormikErrors<Values>)
    setCheckedSteps((current) => new Set(current).add(step))
    const first = STEP_FIELDS[step].find((field) => allErrors[field] || (field === 'fileNumber' && takenByOther))
    if (first) showField(first)
    else goToStep(step + 1)
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (step < LAST_STEP) {
      goNext()
      return
    }
    // The second tap of a double tap on «Siguiente: Hoy»: step 3 hasn't been seen yet.
    if (!submitArmed) return
    // A problem left in an earlier step (or a reactivated rule): open that step first.
    const allErrors = validate(values)
    const first = FIELD_ORDER.find((field) => allErrors[field])
    if (first) showField(first)
    void formik.submitForm()
  }

  // After a step change, focus the step's heading; after an error, the field to fix. A field's
  // error can render after this runs (Formik validates asynchronously), so a target whose control
  // isn't found yet stays pending and is retried when the errors change.
  useFocusRequest(
    focusTarget,
    (target) => {
      if (target.kind === 'heading') {
        headingRefs.current[target.step]?.focus()
        return true
      }
      const { field } = target
      const section = headingRefs.current[stepOf(field)]?.closest('section')
      const control =
        formRef.current?.querySelector<HTMLElement>(`[name="${field}"], [data-field="${field}"]`) ??
        section?.querySelector<HTMLElement>('[aria-invalid="true"]')
      if (!control) return false
      control.focus()
      return true
    },
    formik.errors,
  )

  const stepChecked = formik.submitCount > 0 || checkedSteps.has(step)
  const missingCount = stepChecked ? STEP_FIELDS[step].filter((field) => (formik.errors as FieldErrors)[field]).length : 0

  let fileNumberStatus: { tone: Tone | 'neutral'; text: string } | null = null
  if (!fileNumberEdited) {
    if (suggestion.isPending) fileNumberStatus = { tone: 'neutral', text: copy.computing }
    else if (suggestion.isError) fileNumberStatus = { tone: 'neutral', text: copy.autoLater }
  } else if (manualNumber && isValidFileNumber(manualNumber)) {
    if (availability.isFetching || manualNumber !== debouncedNumber) fileNumberStatus = { tone: 'neutral', text: copy.checking }
    else if (availability.isError) fileNumberStatus = { tone: 'warning', text: copy.checkFailed }
    else if (availability.data?.available) fileNumberStatus = { tone: 'success', text: copy.available }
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

  const stepHeading = (index: number) => (
    <h2
      id={`${headingId}-${index}`}
      ref={(element) => {
        headingRefs.current[index] = element
      }}
      tabIndex={-1}
      className={styles['new-patient-form__step-title']}
    >
      {STEP_NAMES[index]}
    </h2>
  )

  return (
    <form ref={formRef} className={styles['new-patient-form']} onSubmit={submit} noValidate data-unsaved-changes-scope="">
      <header className={styles['new-patient-form__header']}>
        <div className={styles['new-patient-form__title-row']}>
          <IconButtonLink href={ROUTES.arrival} icon="close" label={copy.cancel} />
          <h1 className={styles['new-patient-form__title']}>{copy.title}</h1>
        </div>
        <p className={styles['new-patient-form__intro']}>{copy.intro}</p>
        <Stepper steps={STEP_NAMES} current={step} label={copy.steps} />
      </header>

      {missingCount > 0 ? <Alert tone="error" role="alert" title={formCopy.missing(missingCount)} /> : null}

      <section
        hidden={step !== 0}
        aria-labelledby={`${headingId}-0`}
        className={styles['new-patient-form__step']}
      >
        {stepHeading(0)}
        <Card variant="recessed" padding="sm" className={styles['new-patient-form__file-number']}>
          <Field label={copy.fileNumber} required hint={copy.fileNumberHint} error={fileNumberError}>
            <Input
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
            />
          </Field>
          <div className={styles['new-patient-form__file-status']}>
            {!fileNumberEdited && suggestion.data ? <Badge tone="info">{copy.suggested}</Badge> : null}
            {fileNumberStatus ? (
              <InlineMessage tone={fileNumberStatus.tone}>{fileNumberStatus.text}</InlineMessage>
            ) : null}
            {fileNumberEdited && suggestion.data ? (
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  setFileNumberEdited(false)
                  void setFieldValue('fileNumber', '')
                }}
              >
                {copy.useSuggested(suggestion.data.suggested)}
              </Button>
            ) : null}
          </div>
        </Card>

        <Field label={copy.petName} required error={errorFor('petName')}>
          <Input
            name="petName"
            // The file number is pre-filled with a suggestion; the pet's name is the first thing to type.
            autoFocus
            autoComplete="off"
            autoCapitalize="words"
            maxLength={60}
            value={values.petName}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
          />
        </Field>
        <ChoiceGroup legend={copy.species} error={errorFor('species')}>
          {SPECIES_OPTIONS.map((option) => (
            <Choice
              key={option.value}
              type="radio"
              appearance="chip"
              name="species"
              value={option.value}
              checked={values.species === option.value}
              onChange={() => void setFieldValue('species', option.value, revalidateChips)}
              label={option.label}
            />
          ))}
        </ChoiceGroup>
        {values.species === PatientSpecies.OTHER ? (
          <Field label={copy.speciesOther} required error={errorFor('speciesOther')}>
            <Input
              name="speciesOther"
              autoComplete="off"
              maxLength={40}
              value={values.speciesOther}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
            />
          </Field>
        ) : null}
        <ChoiceGroup legend={copy.sex} error={errorFor('sex')}>
          {SEX_OPTIONS.map((option) => (
            <Choice
              key={option.value}
              type="radio"
              appearance="chip"
              name="sex"
              value={option.value}
              checked={values.sex === option.value}
              onChange={() => void setFieldValue('sex', option.value, revalidateChips)}
              label={option.label}
            />
          ))}
        </ChoiceGroup>
        <ChoiceGroup legend={copy.age} optional>
          {AGE_MODE_OPTIONS.map((option) => (
            <Choice
              key={option.value}
              type="radio"
              appearance="chip"
              name="ageMode"
              value={option.value}
              checked={values.ageMode === option.value}
              onChange={() => void setFieldValue('ageMode', option.value)}
              label={option.label}
            />
          ))}
        </ChoiceGroup>
        {values.ageMode === AGE_MODE.APPROX ? (
          <div className={styles['new-patient-form__age']}>
            <Field
              label={copy.ageAmount}
              error={errorFor('ageAmount')}
              hint={values.ageUnit === AGE_UNIT.MONTHS ? `0 = ${copy.underOneMonth.toLowerCase()}` : undefined}
            >
              <Input
                name="ageAmount"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                maxLength={2}
                value={values.ageAmount}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
              />
            </Field>
            <ChoiceGroup legend={copy.ageUnit}>
              {AGE_UNIT_OPTIONS.map((option) => (
                <Choice
                  key={option.value}
                  type="radio"
                  appearance="chip"
                  name="ageUnit"
                  value={option.value}
                  checked={values.ageUnit === option.value}
                  onChange={() => void setFieldValue('ageUnit', option.value)}
                  label={option.label}
                />
              ))}
            </ChoiceGroup>
          </div>
        ) : (
          <Field label={copy.ageDate} error={errorFor('birthDate')}>
            <Input
              name="birthDate"
              type="date"
              max={clinicToday()}
              value={values.birthDate}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
            />
          </Field>
        )}
        <Field label={copy.breed} optional>
          <Input
            name="breed"
            autoComplete="off"
            autoCapitalize="words"
            maxLength={60}
            value={values.breed}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
          />
        </Field>
      </section>

      <section
        hidden={step !== 1}
        aria-labelledby={`${headingId}-1`}
        className={styles['new-patient-form__step']}
      >
        {stepHeading(1)}
        {linkedOwner ? (
          <Card variant="recessed" padding="sm" className={styles['new-patient-form__owner-card']}>
            <span>
              <span className={styles['new-patient-form__owner-label']}>{copy.ownerLinked}: </span>
              <strong>{linkedOwner.displayName}</strong>
              {linkedOwner.phoneMasked ? ` · ${linkedOwner.phoneMasked}` : null}
            </span>
            <Button variant="text" size="sm" onClick={() => setLinkedOwner(null)}>
              {copy.changeOwner}
            </Button>
          </Card>
        ) : (
          <>
            <Field label={copy.ownerPhone} optional hint={copy.ownerPhoneHint} error={errorFor('ownerPhone')}>
              <Input
                name="ownerPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="0000-0000"
                maxLength={20}
                value={values.ownerPhone}
                onChange={(event) => {
                  applyDigitMask(event.target, formatPhoneInput)
                  formik.handleChange(event)
                }}
                onBlur={formik.handleBlur}
              />
            </Field>
            <OwnerMatches kind={OWNER_MATCH_KIND.PHONE} people={phoneMatches} onUse={linkExistingOwner} />
            <div className={styles['new-patient-form__pair']}>
              <Field label={copy.ownerFirstNames} required error={errorFor('ownerFirstNames')}>
                <Input
                  name="ownerFirstNames"
                  autoComplete="off"
                  autoCapitalize="words"
                  maxLength={80}
                  value={values.ownerFirstNames}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                />
              </Field>
              <Field label={copy.ownerLastNames} required error={errorFor('ownerLastNames')}>
                <Input
                  name="ownerLastNames"
                  autoComplete="off"
                  autoCapitalize="words"
                  maxLength={80}
                  value={values.ownerLastNames}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                />
              </Field>
            </div>
            <Field label={copy.dui} optional error={errorFor('ownerDui')}>
              <Input
                name="ownerDui"
                inputMode="numeric"
                autoComplete="off"
                placeholder="00000000-0"
                maxLength={12}
                value={values.ownerDui}
                onChange={(event) => {
                  applyDigitMask(event.target, formatDuiInput)
                  setServerErrors(({ ownerDui, ...rest }) => (void ownerDui, rest))
                  formik.handleChange(event)
                }}
                onBlur={formik.handleBlur}
              />
            </Field>
            <OwnerMatches kind={OWNER_MATCH_KIND.DUI} people={duiMatch ? [duiMatch] : []} onUse={linkExistingOwner} />
          </>
        )}
      </section>

      <section
        hidden={step !== 2}
        aria-labelledby={`${headingId}-2`}
        className={styles['new-patient-form__step']}
      >
        {stepHeading(2)}
        <TodayVisitFields
          sex={values.sex}
          ownerName={linkedOwner?.displayName}
          ownerPhoneMasked={linkedOwner?.phoneMasked}
          value={values.visit}
          errors={{ companionFirstNames: errorFor('companionFirstNames'), companionPhone: errorFor('companionPhone') }}
          onChange={(next) => void setFieldValue('visit', next, formik.submitCount > 0 || checkedSteps.has(2))}
        />
      </section>

      {duplicates ? (
        <DuplicatePanel
          state={duplicates}
          busy={mutation.isPending}
          onUseOwner={linkExistingOwner}
          onConfirmNew={() => {
            confirmNotDuplicate.current = true
            void formik.submitForm()
          }}
        />
      ) : null}

      <div className={styles['new-patient-form__footer']}>
        {showBanner ? (
          <InlineMessage tone="error" role="alert">
            {errorMessage(mutation.error)}
          </InlineMessage>
        ) : null}
        {mutation.isPaused ? <InlineMessage tone="warning">{formCopy.pending}</InlineMessage> : null}
        {isSlow && !mutation.isPaused ? <InlineMessage tone="warning">{formCopy.slow}</InlineMessage> : null}
        <div className={styles['new-patient-form__actions']}>
          {step > 0 ? (
            <Button variant="secondary" size="lg" iconStart="arrow-left" onClick={() => goToStep(step - 1)}>
              {copy.back}
            </Button>
          ) : null}
          {step < LAST_STEP ? (
            <Button key="next" type="submit" size="lg" iconEnd="arrow-right" onPointerDown={keepFocus}>
              {copy.next(STEP_NAMES[step + 1])}
            </Button>
          ) : (
            <Button
              key="submit"
              type="submit"
              size="lg"
              loading={mutation.isPending}
              onPointerDown={keepFocus}
              className={submitArmed ? undefined : styles['new-patient-form__submit--arming']}
            >
              {mutation.isPending ? copy.submitting : copy.submit}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
