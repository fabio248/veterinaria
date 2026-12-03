'use client'

import Link from 'next/link'

import { duplicateCopy as copy } from '@/i18n/es/arrival'
import { formatList } from '@/i18n/es/format'
import { focusOnMount } from '@/lib/dom/focus-on-mount'
import { ROUTES } from '@/lib/routes'
import type {
  DuplicatePatientCandidate,
  DuplicatePersonCandidate,
} from '@/modules/arrival/schema/arrival.schema'

import styles from './duplicate-panel.module.scss'

export const DUPLICATE_KIND = {
  /** Phone already on file: may still be a different person. */
  PERSON_PHONE: 'personPhone',
  /** DUI already on file: always the same person. */
  PERSON_DUI: 'personDui',
  PATIENT: 'patient',
} as const

export type DuplicateState =
  | { kind: typeof DUPLICATE_KIND.PERSON_PHONE | typeof DUPLICATE_KIND.PERSON_DUI; candidates: DuplicatePersonCandidate[] }
  | { kind: typeof DUPLICATE_KIND.PATIENT; candidates: DuplicatePatientCandidate[] }

type DuplicatePanelProps = {
  state: DuplicateState
  onUseOwner: (owner: DuplicatePersonCandidate) => void
  /** Resubmit with `confirmNotDuplicate`. */
  onConfirmNew: () => void
  busy: boolean
}

/**
 * «¿Es alguno de estos?» — shown when the server suspects the owner or pet is already registered.
 * Takes focus when it appears. The form clears the duplicates before every resubmit, so a second
 * answer mounts a new panel; if that ever changes, give the panel a `key`.
 */
export function DuplicatePanel({ state, onUseOwner, onConfirmNew, busy }: DuplicatePanelProps) {
  return (
    <section ref={focusOnMount} tabIndex={-1} aria-labelledby="duplicate-title" className={styles['duplicate-panel']}>
      <h2 id="duplicate-title" className={styles['duplicate-panel__title']}>
        {copy.title}
      </h2>

      {state.kind === DUPLICATE_KIND.PATIENT ? (
        <>
          <p>{copy.samePet}</p>
          <ul className={styles['duplicate-panel__list']}>
            {state.candidates.map((patient) => (
              <li key={patient.id} className={styles['duplicate-panel__item']}>
                <span className={styles['duplicate-panel__line']}>
                  {copy.petLine(patient.name, patient.fileNumber, patient.ownerName)}
                  {patient.ownerPhoneMasked ? ` · ${patient.ownerPhoneMasked}` : ''}
                </span>
                <Link
                  href={ROUTES.arrivalPatient(patient.id)}
                  // Choosing the existing patient is the decision to drop this form: don't ask again.
                  data-leave-without-asking=""
                  className={styles['duplicate-panel__button']}
                >
                  {copy.isThis}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={onConfirmNew} className={styles['duplicate-panel__secondary']}>
            {copy.notThisPet}
          </button>
        </>
      ) : (
        <>
          <ul className={styles['duplicate-panel__list']}>
            {state.candidates.map((person) => (
              <li key={person.id} className={styles['duplicate-panel__item']}>
                <span className={styles['duplicate-panel__line']}>
                  {state.kind === DUPLICATE_KIND.PERSON_DUI
                    ? copy.duiTaken(person.displayName)
                    : copy.phoneTaken(person.displayName)}
                </span>
                <span className={styles['duplicate-panel__meta']}>
                  {person.pets.length > 0
                    ? copy.pets(
                        formatList([
                          ...person.pets.map((pet) => `${pet.name} (${pet.fileNumber})`),
                          ...(person.petCount > person.pets.length
                            ? [copy.morePets(person.petCount - person.pets.length)]
                            : []),
                        ]),
                      )
                    : copy.noPets}
                </span>
                <button type="button" onClick={() => onUseOwner(person)} className={styles['duplicate-panel__button']}>
                  {copy.useOwner(person.displayName)}
                </button>
              </li>
            ))}
          </ul>
          {state.kind === DUPLICATE_KIND.PERSON_PHONE ? (
            <button type="button" disabled={busy} onClick={onConfirmNew} className={styles['duplicate-panel__secondary']}>
              {copy.notThisPerson}
            </button>
          ) : null}
        </>
      )}
    </section>
  )
}
