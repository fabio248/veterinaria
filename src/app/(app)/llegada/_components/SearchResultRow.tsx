import Link from 'next/link'

import { SpeciesIcon } from '@/components/SpeciesIcon'
import { PatientSex } from '@/generated/prisma/enums'
import { arrivalSearchCopy as copy } from '@/i18n/es/arrival'
import { MATCH_FIELD_LABEL, SEX_LABEL, TODAY_ENTRY_LABEL } from '@/i18n/es/enums'
import { formatAge, formatList, formatShortDate } from '@/i18n/es/format'
import { ROUTES } from '@/lib/routes'
import type { PatientHit } from '@/modules/arrival/schema/search.schema'
import { ageInMonths } from '@/modules/patients/age'

import styles from './search-result-row.module.scss'

const SEX_GLYPH: Record<PatientSex, string> = {
  [PatientSex.MALE]: '♂',
  [PatientSex.FEMALE]: '♀',
  [PatientSex.UNKNOWN]: '',
}

type SearchResultRowProps = {
  hit: PatientHit
  /** Clinic-local `YYYY-MM-DD`, for the age. */
  today: string
}

/** One patient. Line 1: who; line 2: whose; line 3: how to tell it apart; then why it matched. */
export function SearchResultRow({ hit, today }: SearchResultRowProps) {
  const details = [
    hit.breed,
    hit.birthDate ? formatAge(ageInMonths(hit.birthDate, today), hit.birthDateEstimated) : null,
    hit.lastVisitAt ? copy.lastVisit(formatShortDate(hit.lastVisitAt)) : null,
  ].filter((part): part is string => part !== null)

  return (
    <li className={styles['search-result-row']}>
      <Link href={ROUTES.arrivalPatient(hit.id)} className={styles['search-result-row__link']}>
        <span className={styles['search-result-row__icon']}>
          <SpeciesIcon species={hit.species} label={hit.speciesOther ?? undefined} />
        </span>
        <span className={styles['search-result-row__body']}>
          <span className={styles['search-result-row__line-main']}>
            <span className={styles['search-result-row__name']}>{hit.name}</span>
            {SEX_GLYPH[hit.sex] ? (
              <span className={styles['search-result-row__sex']} role="img" aria-label={SEX_LABEL[hit.sex]}>
                {SEX_GLYPH[hit.sex]}
              </span>
            ) : null}
            <span className={styles['search-result-row__file-number']}>
              <span className={styles['search-result-row__sr']}>{copy.fileNumber} </span>
              {hit.fileNumber}
            </span>
          </span>

          {hit.todayEntries.length > 0 ? (
            <span className={styles['search-result-row__badges']}>
              {hit.todayEntries.map((entry) => (
                <span key={entry.id} className={styles['search-result-row__badge']}>
                  {copy.todayEntry(TODAY_ENTRY_LABEL[entry.status], entry.turnNumber)}
                </span>
              ))}
            </span>
          ) : null}

          <span className={styles['search-result-row__owner']}>
            <span className={styles['search-result-row__owner-name']}>{hit.owner.displayName}</span>
            {hit.owner.phoneMasked ? (
              <span className={styles['search-result-row__owner-phone']}>{hit.owner.phoneMasked}</span>
            ) : null}
          </span>
          {hit.matchedPerson ? (
            <span className={styles['search-result-row__line']}>{copy.broughtBefore(hit.matchedPerson.displayName)}</span>
          ) : null}
          {hit.owner.duiMasked ? (
            <span className={styles['search-result-row__line']}>{copy.duiMatched(hit.owner.duiMasked)}</span>
          ) : null}
          {details.length > 0 ? (
            <span className={styles['search-result-row__details']}>{details.join(' · ')}</span>
          ) : null}
          <span className={styles['search-result-row__match']}>
            {copy.matchedOn(formatList(hit.matchedOn.map((field) => MATCH_FIELD_LABEL[field])))}
          </span>
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['search-result-row__chevron']}>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>
    </li>
  )
}
