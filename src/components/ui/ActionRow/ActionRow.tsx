import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cx } from '../cx'
import styles from './action-row.module.scss'

type RowContentProps = {
  /** Leading visual: species icon, turn number, avatar. */
  leading?: ReactNode
  /** Main line (patient name, «Turno 3, Firulais»). Also the row's accessible name, with the description. */
  label: ReactNode
  /** Secondary lines under the title. */
  description?: ReactNode
  /** Trailing content: badges, time, chevron. */
  trailing?: ReactNode
  /** Accent stripe on the left. `alert` is for clinical alerts only (emergency); pair it with a badge. */
  accent?: 'none' | 'brand' | 'alert'
}

function RowContent({ leading, label, description, trailing }: RowContentProps) {
  return (
    <>
      {leading ? <span className={styles['action-row__media']}>{leading}</span> : null}
      <span className={styles['action-row__text']}>
        <span className={styles['action-row__title']}>{label}</span>
        {description ? <span className={styles['action-row__description']}>{description}</span> : null}
      </span>
      {trailing ? <span className={styles['action-row__meta']}>{trailing}</span> : null}
    </>
  )
}

const rowClass = (accent: RowContentProps['accent'], className?: string) =>
  cx(styles['action-row'], accent && accent !== 'none' && styles[`action-row--accent-${accent}`], className)

/** A tappable card row that opens something on the same page (a sheet, a detail). Supports aria-pressed. */
export function ActionRowButton({
  leading,
  label,
  description,
  trailing,
  accent,
  className,
  type = 'button',
  ...props
}: RowContentProps & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button type={type} className={rowClass(accent, className)} {...props}>
      <RowContent leading={leading} label={label} description={description} trailing={trailing} />
    </button>
  )
}

/** A tappable card row that navigates (search results, lists of records). */
export function ActionRowLink({
  leading,
  label,
  description,
  trailing,
  accent,
  className,
  ...props
}: RowContentProps & Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link className={rowClass(accent, className)} {...props}>
      <RowContent leading={leading} label={label} description={description} trailing={trailing} />
    </Link>
  )
}
