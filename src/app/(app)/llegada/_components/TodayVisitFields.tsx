'use client'

import { Choice, ChoiceGroup, Field, Input, Switch } from '@/components/ui'
import { VisitReason, type PatientSex } from '@/generated/prisma/enums'
import { visitFieldsCopy as copy } from '@/i18n/es/arrival'
import { VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { applyDigitMask } from '@/lib/dom/input-mask'
import { canonicalPhone, formatPhoneInput } from '@/modules/people/phone'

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
  /** Owner's masked phone, shown under the name. */
  ownerPhoneMasked?: string | null
  companions?: { id: string; displayName: string }[]
  value: VisitFieldsValue
  errors: VisitFieldsErrors
  onChange: (value: VisitFieldsValue) => void
}

/** «¿Quién lo trae hoy?», «Emergencia», motivo and nota — shared by both arrival screens. */
export function TodayVisitFields({
  sex,
  ownerName,
  ownerPhoneMasked,
  companions = [],
  value,
  errors,
  onChange,
}: TodayVisitFieldsProps) {
  const set = <K extends keyof VisitFieldsValue>(key: K, next: VisitFieldsValue[K]) => onChange({ ...value, [key]: next })

  const broughtByOptions = [
    {
      value: BROUGHT_BY_OWNER,
      label: ownerName ?? copy.owner,
      description: ownerName ? [copy.ownerRole, ownerPhoneMasked].filter(Boolean).join(' · ') : undefined,
    },
    ...companions.map((person) => ({ value: person.id, label: person.displayName, description: copy.companionBefore })),
    { value: BROUGHT_BY_OTHER, label: copy.otherPerson, description: copy.otherPersonHint },
  ]

  return (
    <div className={styles['today-visit-fields']}>
      <ChoiceGroup legend={copy.whoBrings[sex || 'UNKNOWN']} layout="column">
        {broughtByOptions.map((option) => (
          <Choice
            key={option.value}
            type="radio"
            appearance="tile"
            name="broughtBy"
            value={option.value}
            checked={value.broughtBy === option.value}
            onChange={() => set('broughtBy', option.value)}
            label={option.label}
            description={option.description}
          />
        ))}
      </ChoiceGroup>

      {value.broughtBy === BROUGHT_BY_OTHER ? (
        <div className={styles['today-visit-fields__companion']}>
          <Field label={copy.firstNames} required error={errors.companionFirstNames}>
            {/* data-field, not name: a name would add keys to the form's data. */}
            <Input
              data-field="companionFirstNames"
              autoComplete="off"
              autoCapitalize="words"
              value={value.companionFirstNames}
              onChange={(event) => set('companionFirstNames', event.target.value)}
            />
          </Field>
          <Field label={copy.lastNames} optional>
            <Input
              autoComplete="off"
              autoCapitalize="words"
              value={value.companionLastNames}
              onChange={(event) => set('companionLastNames', event.target.value)}
            />
          </Field>
          <Field label={copy.phone} optional error={errors.companionPhone}>
            <Input
              data-field="companionPhone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="0000-0000"
              maxLength={20}
              value={value.companionPhone}
              onChange={(event) => {
                applyDigitMask(event.target, formatPhoneInput)
                set('companionPhone', event.target.value)
              }}
            />
          </Field>
        </div>
      ) : null}

      <Switch
        label={copy.emergency}
        description={copy.emergencyOff}
        onDescription={copy.emergencyOn}
        tone="alert"
        checked={value.isEmergency}
        onChange={(next) => set('isEmergency', next)}
      />

      <ChoiceGroup legend={copy.reasons} optional>
        {REASON_OPTIONS.map((option) => (
          <Choice
            key={option.value}
            type="checkbox"
            appearance="chip"
            name="reasons"
            value={option.value}
            checked={value.reasons.includes(option.value)}
            onChange={() =>
              set(
                'reasons',
                value.reasons.includes(option.value)
                  ? value.reasons.filter((reason) => reason !== option.value)
                  : [...value.reasons, option.value],
              )
            }
            label={option.label}
          />
        ))}
      </ChoiceGroup>

      <Field label={copy.note} optional hint={copy.noteHint}>
        <Input
          placeholder={copy.notePlaceholder}
          maxLength={280}
          autoComplete="off"
          value={value.note}
          onChange={(event) => set('note', event.target.value)}
        />
      </Field>
    </div>
  )
}
