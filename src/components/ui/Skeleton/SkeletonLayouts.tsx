import type { CSSProperties } from 'react'

import { cx } from '../cx'
import { Skeleton, SkeletonText } from './Skeleton'
import styles from './skeleton-layouts.module.scss'

/**
 * Skeletons shaped like the shared components they stand in for. All responsive in CSS only (they
 * render on the server, in route `loading.tsx` files, before any media query hook could run): what
 * changes between phone and desktop follows the real component's breakpoints.
 */

/** Stands in for `PageHeader`: back link, title, description and actions (below the title on phones). */
export function PageHeaderSkeleton({
  back = false,
  description = true,
  actions = 0,
  media = false,
}: {
  back?: boolean
  description?: boolean
  /** Number of action buttons on the right. */
  actions?: number
  /** A leading avatar or species icon. */
  media?: boolean
}) {
  return (
    <div aria-hidden="true" className={styles['page-header']}>
      {back ? <Skeleton shape="text" width={140} /> : null}
      <div className={styles['page-header__row']}>
        {media ? <Skeleton shape="circle" width={56} /> : null}
        <div className={styles['page-header__text']}>
          <Skeleton shape="title" width="min(280px, 70%)" />
          {description ? <Skeleton shape="text" width="min(360px, 90%)" /> : null}
        </div>
        {actions > 0 ? (
          <div className={styles['page-header__actions']}>
            {Array.from({ length: actions }, (_, index) => (
              <Skeleton key={index} className={styles.button} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Stands in for an `ActionRowList` or a list of cards: each row has a leading media block, two
 * text lines and (optionally) a trailing badge or button.
 */
export function ListSkeleton({
  rows = 4,
  media = 'circle',
  trailing = true,
  separated = false,
  lines = 2,
  className,
}: {
  rows?: number
  /** Text lines per row: 2 (title + description) or 3 (search results: patient, owner, details). */
  lines?: 2 | 3
  media?: 'circle' | 'tile' | 'none'
  trailing?: boolean
  /** Rows as separate cards (queue, search results) instead of one card with dividers. */
  separated?: boolean
  className?: string
}) {
  return (
    <ul aria-hidden="true" className={cx(styles.list, separated && styles['list--separated'], className)}>
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className={styles.list__row}>
          {media === 'circle' ? <Skeleton shape="circle" /> : null}
          {media === 'tile' ? <Skeleton className={styles.list__tile} /> : null}
          <div className={styles.list__text}>
            {/* Vary the widths a little, so the list doesn't read as a striped pattern. */}
            <Skeleton shape="text" width={`${[55, 40, 65, 48][index % 4]}%`} className={styles.list__title} />
            <Skeleton shape="text" width={`${[75, 60, 70, 82][index % 4]}%`} />
            {lines === 3 ? <Skeleton shape="text" width={`${[45, 52, 38, 60][index % 4]}%`} /> : null}
          </div>
          {trailing ? <Skeleton shape="pill" width={72} height={24} className={styles.list__trailing} /> : null}
        </li>
      ))}
    </ul>
  )
}

/**
 * Stands in for `Table` (with `stackOnPhone`): a header row and cell lines from tablet up; on
 * phones, stacked cards with a title line and «label: value» lines, like the real table.
 */
export function TableSkeleton({ columns = 4, rows = 6 }: { columns?: number; rows?: number }) {
  const cells = Array.from({ length: columns }, (_, index) => index)
  return (
    <div aria-hidden="true" className={styles.table}>
      <div className={cx(styles.table__row, styles['table__row--head'])} style={{ '--columns': columns } as CSSProperties}>
        {cells.map((cell) => (
          <Skeleton key={cell} shape="text" width={cell === 0 ? '60%' : '45%'} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className={styles.table__row} style={{ '--columns': columns } as CSSProperties}>
          {cells.map((cell) => (
            <div key={cell} className={cx(styles.table__cell, cell === 0 && styles['table__cell--title'])}>
              {cell > 0 ? <Skeleton shape="text" width={64} className={styles['table__cell-label']} /> : null}
              <Skeleton shape="text" width={`${[70, 85, 55, 65, 75][(row + cell) % 5]}%`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Stands in for a `Card` with a `CardHeader` and a `DescriptionList` (or a paragraph). */
export function CardSkeleton({
  header = true,
  lines = 3,
  layout = 'list',
  className,
}: {
  header?: boolean
  lines?: number
  /** `list`: label/value pairs (stacked on phones, side by side from tablet) · `tiles`: a grid of facts · `text`: a paragraph. */
  layout?: 'list' | 'tiles' | 'text'
  className?: string
}) {
  return (
    <div aria-hidden="true" className={cx(styles.card, className)}>
      {header ? <Skeleton shape="text" width="35%" className={styles.card__header} /> : null}
      {layout === 'text' ? (
        <SkeletonText lines={lines} />
      ) : (
        <div
          className={cx(styles.card__facts, layout === 'tiles' && styles['card__facts--tiles'])}
          // Tiles: up to 3 across on phones (StatGroup counts), all in one row from tablet.
          style={layout === 'tiles' ? ({ '--tiles': lines, '--tiles-phone': lines <= 3 ? lines : 2 } as CSSProperties) : undefined}
        >
          {Array.from({ length: lines }, (_, index) => (
            <div key={index} className={styles.card__fact}>
              <Skeleton shape="text" width={layout === 'tiles' ? '50%' : 96} />
              <Skeleton shape="text" width={`${[60, 45, 70, 50][index % 4]}%`} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Stands in for a form in a `Card`: labelled fields and the submit button. */
export function FormSkeleton({
  fields = 4,
  card = true,
  columns = 1,
  submit = true,
}: {
  fields?: number
  card?: boolean
  /** Fields side by side from tablet up (filter bars); always one column on phones. */
  columns?: 1 | 2 | 3
  submit?: boolean
}) {
  return (
    <div aria-hidden="true" className={cx(styles.form, card && styles.card)}>
      <div className={cx(styles.form__fields, columns > 1 && styles[`form__fields--${columns}`])}>
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className={styles.form__field}>
            <Skeleton shape="text" width={[120, 90, 150, 110][index % 4]} />
            <Skeleton className={styles.form__control} />
          </div>
        ))}
      </div>
      {submit ? <Skeleton className={cx(styles.button, styles.form__submit)} /> : null}
    </div>
  )
}

/** Stands in for a `SearchInput` followed by a `SegmentedControl` / `TabNav` (filters). */
export function ToolbarSkeleton({ search = true, filters = 3 }: { search?: boolean; filters?: number }) {
  return (
    <div aria-hidden="true" className={styles.toolbar}>
      {search ? <Skeleton className={styles.toolbar__search} /> : null}
      {filters > 0 ? (
        <div className={styles.toolbar__filters}>
          {Array.from({ length: filters }, (_, index) => (
            <Skeleton key={index} shape="pill" width={[72, 84, 92][index % 3]} height={40} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
