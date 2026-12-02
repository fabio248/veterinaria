'use client'

import { Button } from '@/components/ui'
import { duplicateCopy, ownerMatchCopy as copy } from '@/i18n/es/arrival'
import { formatList } from '@/i18n/es/format'
import type { DuplicatePersonCandidate } from '@/modules/arrival/schema/arrival.schema'

import styles from './owner-matches.module.scss'

export const OWNER_MATCH_KIND = { PHONE: 'phone', DUI: 'dui' } as const
export type OwnerMatchKind = (typeof OWNER_MATCH_KIND)[keyof typeof OWNER_MATCH_KIND]

type OwnerMatchesProps = {
  kind: OwnerMatchKind
  people: DuplicatePersonCandidate[]
  onUse: (person: DuplicatePersonCandidate) => void
}

function petsLine(person: DuplicatePersonCandidate) {
  if (person.pets.length === 0) return duplicateCopy.noPets
  const extra = person.petCount - person.pets.length
  return duplicateCopy.pets(
    formatList([
      ...person.pets.map((pet) => `${pet.name} (${pet.fileNumber})`),
      ...(extra > 0 ? [duplicateCopy.morePets(extra)] : []),
    ]),
  )
}

/**
 * «Este teléfono ya es de …» right under the field that matched, while typing the owner of a
 * new patient: one tap links the existing person instead of creating a duplicate. A phone may be
 * shared (a family number), so it only suggests; a DUI is always the same person.
 * Polite live region: announced without moving focus away from the field being typed.
 */
export function OwnerMatches({ kind, people, onUse }: OwnerMatchesProps) {
  return (
    <div role="status" aria-live="polite" className={styles['owner-matches']}>
      {people.length > 0 ? (
        <>
          <ul className={styles['owner-matches__list']}>
            {people.map((person) => (
              <li key={person.id} className={styles['owner-matches__item']}>
                <span className={styles['owner-matches__line']}>
                  {kind === OWNER_MATCH_KIND.DUI
                    ? duplicateCopy.duiTaken(person.displayName)
                    : duplicateCopy.phoneTaken(person.displayName)}
                </span>
                <span className={styles['owner-matches__meta']}>{petsLine(person)}</span>
                <Button variant="secondary" onClick={() => onUse(person)} className={styles['owner-matches__use']}>
                  {duplicateCopy.useOwner(person.displayName)}
                </Button>
              </li>
            ))}
          </ul>
          {kind === OWNER_MATCH_KIND.PHONE ? <p className={styles['owner-matches__hint']}>{copy.otherPerson}</p> : null}
        </>
      ) : null}
    </div>
  )
}
