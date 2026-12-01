'use client'

import type { ComponentProps } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import { ariaSort, directionLabel, nextSort, type SortField, type SortValue } from '../sort'
import styles from './table.module.scss'

type SortableHeaderProps<K extends string> = Omit<ComponentProps<'th'>, 'children' | 'onChange'> & {
  field: SortField<K>
  /** The table's current sort (controlled). */
  value: SortValue<K>
  /** Called with the next sort when the header is clicked. */
  onChange: (next: SortValue<K>) => void
}

/**
 * A column header that sorts the table: a <th> with a real button inside. The active column gets
 * `aria-sort` and an arrow (up = ascending); the others show a neutral two-way arrow. The <th> is
 * named by the column label alone (screen readers repeat it for every cell), while the button says
 * what clicking does («Nombre: ordenar Z–A»). Controlled: pair it with a `SortSheet` on phones.
 */
export function SortableHeader<K extends string>({ field, value, onChange, className, ...props }: SortableHeaderProps<K>) {
  const sort = ariaSort(value, field.key)
  const next = nextSort(value, field)
  return (
    <th
      scope="col"
      // Explicit role: a stacked table (stackOnPhone) drops native table semantics.
      role="columnheader"
      aria-sort={sort}
      aria-label={field.label}
      className={cx(styles['table__sort-header'], className)}
      {...props}
    >
      <button
        type="button"
        aria-label={uiCopy.sort.header(field.label, directionLabel(field, next.direction))}
        className={cx(styles['table__sort-button'], sort && styles['table__sort-button--active'])}
        onClick={() => onChange(next)}
      >
        {field.label}
        <Icon name={sort === 'ascending' ? 'arrow-up' : sort === 'descending' ? 'arrow-down' : 'sort'} size={16} />
      </button>
    </th>
  )
}
