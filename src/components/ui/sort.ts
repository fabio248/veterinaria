import { uiCopy } from '@/i18n/es/ui'

/**
 * Sort state shared by `SortableHeader` (desktop column headers) and `SortSheet` (the «Orden» chip
 * on phones): one `SortValue` in the screen's state drives both. Pure helpers, no React.
 */

export type SortDirection = 'asc' | 'desc'

export type SortValue<K extends string = string> = { key: K; direction: SortDirection }

/** One sortable field (a column on desktop, two options in the sheet on phones). */
export type SortField<K extends string = string> = {
  key: K
  /** Column name as shown in the header («Nombre»). */
  label: string
  /** Direction applied when the field becomes the active sort: `asc` (default), `desc` for dates. */
  defaultDirection?: SortDirection
  /**
   * What each direction means for this field. Defaults to «A–Z» / «Z–A»; dates use
   * `uiCopy.sort.chronological`, statuses say which group comes first.
   */
  directionLabels?: Record<SortDirection, string>
}

export function directionLabel(field: SortField, direction: SortDirection): string {
  return (field.directionLabels ?? uiCopy.sort.alphabetical)[direction]
}

/** «Nombre (A–Z)»: the option label in the sheet and the chip's current value. */
export function sortOptionLabel(field: SortField, direction: SortDirection): string {
  return uiCopy.sort.option(field.label, directionLabel(field, direction))
}

/** Clicking a header: flips the active field, or activates another one in its default direction. */
export function nextSort<K extends string>(current: SortValue<K>, field: SortField<K>): SortValue<K> {
  if (current.key === field.key) return { key: field.key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { key: field.key, direction: field.defaultDirection ?? 'asc' }
}

/** `aria-sort` for a header: only the active column carries it (WAI-ARIA sortable table pattern). */
export function ariaSort(current: SortValue, key: string): 'ascending' | 'descending' | undefined {
  if (current.key !== key) return undefined
  return current.direction === 'asc' ? 'ascending' : 'descending'
}

export type SortableValue = string | number | boolean | Date | null | undefined

const collator = new Intl.Collator('es', { sensitivity: 'base' })

function isMissing(value: SortableValue): value is null | undefined {
  return value === null || value === undefined || value === ''
}

/** Ascending comparison: Spanish collation for text (accents and case ignored), numbers, dates. */
export function compareValues(a: SortableValue, b: SortableValue): number {
  if (typeof a === 'string' && typeof b === 'string') return collator.compare(a, b)
  const left = a instanceof Date ? a.getTime() : Number(a)
  const right = b instanceof Date ? b.getTime() : Number(b)
  return left === right ? 0 : left < right ? -1 : 1
}

/**
 * Sorts a copy of `rows` by `value(row, key)`. Stable (ties keep their incoming order, so the
 * server's order is the tiebreaker) and empty values (null, undefined, '') always go last.
 */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  sort: SortValue<K>,
  value: (row: T, key: K) => SortableValue,
): T[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, value: value(row, sort.key) }))
    .sort((a, b) => {
      const aMissing = isMissing(a.value)
      const bMissing = isMissing(b.value)
      if (aMissing || bMissing) return aMissing === bMissing ? a.index - b.index : aMissing ? 1 : -1
      return compareValues(a.value, b.value) * sign || a.index - b.index
    })
    .map((entry) => entry.row)
}
