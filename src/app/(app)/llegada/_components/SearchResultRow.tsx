import Link from 'next/link'

import { SpeciesIcon } from '@/components/SpeciesIcon'
import { Badge, Icon, type IconName } from '@/components/ui'
import { PatientSex, QueueStatus } from '@/generated/prisma/enums'
import { arrivalSearchCopy as copy } from '@/i18n/es/arrival'
import { MATCH_FIELD_LABEL, SEX_LABEL, SPECIES_LABEL, TODAY_ENTRY_LABEL } from '@/i18n/es/enums'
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

/** «Ya en la cola hoy»: an entry still in the queue needs attention before adding another. */
const TODAY_ENTRY_BADGE: Record<QueueStatus, { tone: 'warning' | 'success' | 'neutral'; icon?: IconName }> = {
  [QueueStatus.WAITING]: { tone: 'warning', icon: 'clock' },
  [QueueStatus.CALLED]: { tone: 'warning', icon: 'clock' },
  [QueueStatus.IN_CONSULTATION]: { tone: 'warning', icon: 'clock' },
  [QueueStatus.DONE]: { tone: 'success', icon: 'check' },
  [QueueStatus.NO_SHOW]: { tone: 'neutral' },
  [QueueStatus.CANCELLED]: { tone: 'neutral' },
}

type SearchResultRowProps = {
  hit: PatientHit
  /** Clinic-local `YYYY-MM-DD`, for the age. */
  today: string
  /** Where the row leads: the arrival screen by default; «Expedientes» opens the expediente. */
  href?: string
}

/**
 * One patient. Line 1: who (name, sex, file number); line 2: whose (owner, masked phone);
 * then how to tell it apart (species, breed, age, last visit), today's turn and why it matched.
 */
export function SearchResultRow({ hit, today, href = ROUTES.arrivalPatient(hit.id) }: SearchResultRowProps) {
  const details = [
    hit.speciesOther ?? SPECIES_LABEL[hit.species],
    hit.breed,
    hit.birthDate ? formatAge(ageInMonths(hit.birthDate, today), hit.birthDateEstimated) : null,
    hit.lastVisitAt ? copy.lastVisit(formatShortDate(hit.lastVisitAt)) : null,
  ].filter((part): part is string => part !== null)

  return (
    <li className={styles['search-result-row']}>
      <Link href={href} className={styles['search-result-row__link']}>
        {/* The species is written in the details line; the icon only illustrates it. */}
        <span className={styles['search-result-row__icon']} aria-hidden="true">
          <SpeciesIcon species={hit.species} label={hit.speciesOther ?? undefined} />
        </span>{' '}
        <span className={styles['search-result-row__body']}>
          <span className={styles['search-result-row__line-main']}>
            <span className={styles['search-result-row__name']}>{hit.name}</span>{' '}
            {SEX_GLYPH[hit.sex] ? (
              <span className={styles['search-result-row__sex']}>
                <span aria-hidden="true">{SEX_GLYPH[hit.sex]} </span>
                {SEX_LABEL[hit.sex]}
              </span>
            ) : null}{' '}
            <span className={styles['search-result-row__file-number']}>
              <span className={styles['search-result-row__sr']}>{copy.fileNumber} </span>
              {hit.fileNumber}
            </span>
          </span>{' '}
          <span className={styles['search-result-row__owner']}>
            <span className={styles['search-result-row__owner-name']}>{hit.owner.displayName}</span>{' '}
            {hit.owner.phoneMasked ? (
              <span className={styles['search-result-row__owner-phone']}>{hit.owner.phoneMasked}</span>
            ) : null}
          </span>{' '}
          {hit.matchedPerson ? (
            <span className={styles['search-result-row__line']}>{copy.broughtBefore(hit.matchedPerson.displayName)} </span>
          ) : null}
          {hit.owner.duiMasked ? (
            <span className={styles['search-result-row__line']}>{copy.duiMatched(hit.owner.duiMasked)} </span>
          ) : null}
          {details.length > 0 ? <span className={styles['search-result-row__details']}>{details.join(' · ')} </span> : null}
          {hit.todayEntries.length > 0 ? (
            <span className={styles['search-result-row__badges']}>
              {hit.todayEntries.map((entry) => (
                <Badge key={entry.id} {...TODAY_ENTRY_BADGE[entry.status]}>
                  {copy.todayEntry(TODAY_ENTRY_LABEL[entry.status], entry.turnNumber)}
                </Badge>
              ))}{' '}
            </span>
          ) : null}
          <span className={styles['search-result-row__match']}>
            {copy.matchedOn(formatList(hit.matchedOn.map((field) => MATCH_FIELD_LABEL[field])))}
          </span>
        </span>
        <Icon name="chevron-right" className={styles['search-result-row__chevron']} />
      </Link>
    </li>
  )
}
