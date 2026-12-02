import Link from 'next/link'
import { Children, type ComponentProps, type ReactNode } from 'react'

import { cx } from '../cx'
import styles from './action-row.module.scss'

type RowContentProps = {
  /** Leading visual: species icon, turn number, avatar. */
  leading?: ReactNode
  /** Main line (patient name, «Turno 3, Firulais»). Also the row's accessible name, with the description. */
  label: ReactNode
  /** Secondary text on the title line, after the label (a file number). */
  labelMeta?: ReactNode
  /** Secondary lines under the title. */
  description?: ReactNode
  /** Trailing content: badges, time, chevron. */
  trailing?: ReactNode
  /** Accent stripe on the left. `alert` is for clinical alerts only (emergency); pair it with a badge. */
  accent?: 'none' | 'brand' | 'alert'
}

function RowContent({ leading, label, labelMeta, description, trailing }: RowContentProps) {
  // The {' '} separators keep words apart in the link's accessible name; between flex items
  // they don't render.
  return (
    <>
      {leading ? <span className={styles['action-row__media']}>{leading}</span> : null}{' '}
      <span className={styles['action-row__text']}>
        <span className={styles['action-row__title']}>
          {label}
          {labelMeta ? <> <span className={styles['action-row__title-meta']}>{labelMeta}</span></> : null}
        </span>{' '}
        {description ? <span className={styles['action-row__description']}>{description}</span> : null}
      </span>{' '}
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
  labelMeta,
  description,
  trailing,
  accent,
  className,
  type = 'button',
  ...props
}: RowContentProps & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button type={type} className={rowClass(accent, className)} {...props}>
      <RowContent leading={leading} label={label} labelMeta={labelMeta} description={description} trailing={trailing} />
    </button>
  )
}

/** A tappable card row that navigates (search results, lists of records). */
export function ActionRowLink({
  leading,
  label,
  labelMeta,
  description,
  trailing,
  accent,
  className,
  ...props
}: RowContentProps & Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link className={rowClass(accent, className)} {...props}>
      <RowContent leading={leading} label={label} labelMeta={labelMeta} description={description} trailing={trailing} />
    </Link>
  )
}

/**
 * A row with the same layout that is not itself tappable: its action lives in `trailing`
 * (an `IconButtonLink` «+», say), so the row text isn't swallowed into a link name.
 */
export function ActionRowStatic({
  leading,
  label,
  labelMeta,
  description,
  trailing,
  accent,
  className,
  ...props
}: RowContentProps & Omit<ComponentProps<'div'>, 'children'>) {
  return (
    <div className={rowClass(accent, cx(styles['action-row--static'], className))} {...props}>
      <RowContent leading={leading} label={label} labelMeta={labelMeta} description={description} trailing={trailing} />
    </div>
  )
}

/**
 * Rows grouped in one card with dividers (a list of today's arrivals) instead of separate cards.
 * Each child becomes a list item.
 */
export function ActionRowList({ children, className, ...props }: Omit<ComponentProps<'ul'>, 'children'> & { children: ReactNode }) {
  return (
    <ul className={cx(styles['action-row-list'], className)} {...props}>
      {Children.map(children, (child) => (child ? <li className={styles['action-row-list__item']}>{child}</li> : null))}
    </ul>
  )
}

/**
 * Leading number tile for a row: a turn number. `alert` (emergency) needs a badge or text that
 * says so too. `label` is read before the number («Turno»).
 */
export function ActionRowNumber({ value, label, tone = 'neutral' }: { value: number | string; label?: string; tone?: 'neutral' | 'alert' }) {
  return (
    <span className={cx(styles['action-row__number'], tone === 'alert' && styles['action-row__number--alert'])}>
      {label ? <span className={styles['action-row__sr']}>{label}</span> : null} {value}
    </span>
  )
}
