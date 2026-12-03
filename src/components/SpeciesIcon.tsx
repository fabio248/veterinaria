import { PatientSpecies } from '@/generated/prisma/enums'
import { SPECIES_LABEL } from '@/i18n/es/enums'

import styles from './species-icon.module.scss'

const PATHS: Record<PatientSpecies, React.ReactNode> = {
  [PatientSpecies.DOG]: (
    <>
      <path d="M10 5.2C8.5 4 6.8 4 6 5c-1 1.2-.6 3 .3 4M14 5.2c1.5-1.2 3.2-1.2 4 0 1 1.2.6 3-.3 4" />
      <path d="M7 9c0-2 2.2-3.6 5-3.6S17 7 17 9c0 1.4-.6 2-1.2 2.8.8.8 1.2 1.9 1.2 3.2 0 3-2.4 5-5 5s-5-2-5-5c0-1.3.4-2.4 1.2-3.2C7.6 11 7 10.4 7 9Z" />
      <path d="M10.3 14.5c.5.4 1.2.6 1.7.6s1.2-.2 1.7-.6" />
    </>
  ),
  [PatientSpecies.CAT]: (
    <>
      <path d="M6 4l2 5M18 4l-2 5" />
      <path d="M6.5 9C5.3 10 5 11.6 5 13c0 3.3 3.1 6 7 6s7-2.7 7-6c0-1.4-.3-3-1.5-4-1.3-1-3.3-1.5-5.5-1.5S7.8 8 6.5 9Z" />
      <path d="M7 13.5H4.5M17 13.5h2.5M9.5 15.8c1.6.8 3.4.8 5 0" />
    </>
  ),
  [PatientSpecies.BIRD]: (
    <>
      <path d="M16 7a4 4 0 0 0-8 0v3c0 4 2.5 7 6 8l4 2-1-4c1.5-1.5 2-3.5 2-5" />
      <path d="M16 7h3l-3 2" />
      <circle cx="12.5" cy="7.5" r=".6" />
    </>
  ),
  [PatientSpecies.RABBIT]: (
    <>
      <path d="M10 9C9 6 9 3 10.5 3S12 6 12 9M12 9c0-3 .5-6 2-6s1.5 3 .5 6" />
      <path d="M7 15c0-3.3 2.2-6 5-6s5 2.7 5 6-2.2 5-5 5-5-1.7-5-5Z" />
      <path d="M11 16h2" />
    </>
  ),
  [PatientSpecies.REPTILE]: (
    <>
      <path d="M5 12c0-2 1.8-3.5 4-3.5h4c2.5 0 4.5 1.6 4.5 3.5S15.5 15.5 13 15.5H9.5c-1.4 0-2.5 1-2.5 2.3 0 1 .8 1.7 1.8 1.7H12" />
      <path d="M17.5 12H20l-1.5 1M8 8.5 7 6.5M12 8.5l1-2M9 15.5l-1 2M13 15.5l1 2" />
      <circle cx="16" cy="11.2" r=".5" />
    </>
  ),
  [PatientSpecies.OTHER]: (
    <>
      <circle cx="7.5" cy="8" r="1.6" />
      <circle cx="12" cy="6" r="1.6" />
      <circle cx="16.5" cy="8" r="1.6" />
      <path d="M12 11c-2.8 0-5.2 1.7-5.2 4.2 0 1.6 1.3 2.8 3 2.8 1 0 1.4-.4 2.2-.4s1.2.4 2.2.4c1.7 0 3-1.2 3-2.8C17.2 12.7 14.8 11 12 11Z" />
    </>
  ),
}

type SpeciesIconProps = {
  species: PatientSpecies
  /** Overrides the label, e.g. the «Otro» species name («Hámster»). */
  label?: string
}

export function SpeciesIcon({ species, label }: SpeciesIconProps) {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={label ?? SPECIES_LABEL[species]} className={styles['species-icon']}>
      {PATHS[species]}
    </svg>
  )
}
