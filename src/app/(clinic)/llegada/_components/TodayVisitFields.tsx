'use client'

import { ChipGroup } from '@/components/form/ChipGroup'
import { Switch } from '@/components/form/Switch'
import { TextField } from '@/components/form/TextField'
import { VisitReason, type PatientSex } from '@/generated/prisma/enums'
import { visitFieldsCopy as copy } from '@/i18n/es/arrival'
import { VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { canonicalPhone } from '@/modules/people/phone'

import styles from './today-visit-fields.module.scss'

export const BROUGHT_BY_OWNER = 'owner'
export const BROUGHT_BY_OTHER = 'other'

export type VisitFieldsValue = {
  /** `owner`, `other`, or a past companion's person id. */
  broughtBy: string
  companionFirstNames: string
  companionLastNames: string
  companionPhone: string
  isEmergency: boolean
  reasons: VisitReason[]
  note: string
}

export type VisitFieldsErrors = Partial<Record<'companionFirstNames' | 'companionPhone', string>>

export const EMPTY_VISIT_FIELDS: VisitFieldsValue = {
  broughtBy: BROUGHT_BY_OWNER,
  companionFirstNames: '',
  companionLastNames: '',
  companionPhone: '',
  isEmergency: false,
  reasons: [],
  note: '',
}

// EMERGENCY is recorded by the «Emergencia» switch, not offered as a chip.
const REASON_OPTIONS = Object.values(VisitReason)
  .filter((value) => value !== VisitReason.EMERGENCY)
  .map((value) => ({ value, label: VISIT_REASON_LABEL[value] }))

export function validateVisitFields(value: VisitFieldsValue, phoneInvalid: string): VisitFieldsErrors {
  const errors: VisitFieldsErrors = {}
  if (value.broughtBy !== BROUGHT_BY_OTHER) return errors
  if (!value.companionFirstNames.trim()) errors.companionFirstNames = copy.companionRequired
  if (value.companionPhone.trim() && !canonicalPhone(value.companionPhone)) errors.companionPhone = phoneInvalid
  return errors
}

/** The request's `broughtBy`: omitted for the owner. */
export function toBroughtBy(value: VisitFieldsValue) {
  if (value.broughtBy === BROUGHT_BY_OWNER) return undefined
  if (value.broughtBy === BROUGHT_BY_OTHER) {
    return {
      newPerson: {
        firstNames: value.companionFirstNames.trim(),
        lastNames: value.companionLastNames.trim(),
        phone: value.companionPhone.trim() || undefined,
      },
    }
  }
  return { personId: value.broughtBy }
}

type TodayVisitFieldsProps = {
  sex: PatientSex | ''
  /** Owner's name when known (existing patient or linked owner). */
  ownerName?: string
  companions?: { id: string; displayName: string }[]
  value: VisitFieldsValue
  errors: VisitFieldsErrors
  onChange: (value: VisitFieldsValue) => void
}

/** «¿Quién lo trae hoy?», «Emergencia», motivo and nota — shared by both arrival screens. */
export function TodayVisitFields({ sex, ownerName, companions = [], value, errors, onChange }: TodayVisitFieldsProps) {
  const set = <K extends keyof VisitFieldsValue>(key: K, next: VisitFieldsValue[K]) => onChange({ ...value, [key]: next })

  const broughtByOptions = [
    { value: BROUGHT_BY_OWNER, label: ownerName ? copy.ownerNamed(ownerName) : copy.owner },
    ...companions.map((person) => ({ value: person.id, label: person.displayName })),
    { value: BROUGHT_BY_OTHER, label: copy.otherPerson },
  ]

  return (
    <div className={styles['today-visit-fields']}>
      <ChipGroup
        legend={copy.whoBrings[sex || 'UNKNOWN']}
        name="broughtBy"
        required
        options={broughtByOptions}
        value={value.broughtBy}
        onChange={(next) => set('broughtBy', next)}
      />

      {value.broughtBy === BROUGHT_BY_OTHER ? (
        <div className={styles['today-visit-fields__companion']}>
          <TextField
            label={copy.firstNames}
            required
            autoComplete="off"
            autoCapitalize="words"
            value={value.companionFirstNames}
            error={errors.companionFirstNames}
            onChange={(event) => set('companionFirstNames', event.target.value)}
          />
          <TextField
            label={copy.lastNames}
            autoComplete="off"
            autoCapitalize="words"
            value={value.companionLastNames}
            onChange={(event) => set('companionLastNames', event.target.value)}
          />
          <TextField
            label={copy.phone}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={value.companionPhone}
            error={errors.companionPhone}
            onChange={(event) => set('companionPhone', event.target.value)}
          />
        </div>
      ) : null}

      <Switch
        label={copy.emergency}
        onDescription={copy.emergencyOn}
        tone="danger"
        checked={value.isEmergency}
        onChange={(next) => set('isEmergency', next)}
      />

      <ChipGroup
        legend={copy.reasons}
        name="reasons"
        multiple
        options={REASON_OPTIONS}
        value={value.reasons}
        onChange={(next) => set('reasons', next)}
      />

      <TextField
        label={copy.note}
        placeholder={copy.notePlaceholder}
        maxLength={280}
        autoComplete="off"
        value={value.note}
        onChange={(event) => set('note', event.target.value)}
      />
    </div>
  )
}
