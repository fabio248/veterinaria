import type { ReactNode } from 'react'

import { cx } from '../cx'
import styles from './description-list.module.scss'

export type DescriptionItem = { term: ReactNode; detail: ReactNode; key?: string }

type DescriptionListProps = {
  items: readonly DescriptionItem[]
  /**
   * - `stacked` (default): term above its value; values in a grid from tablet.
   * - `inline`: term and value on one row (short facts in sheets and side panels).
   */
  layout?: 'stacked' | 'inline'
  /** Shown for a null/undefined/empty detail. */
  empty?: ReactNode
  className?: string
}

/** Key/value facts: patient data, consultation meta, vital signs. */
export function DescriptionList({ items, layout = 'stacked', empty = '—', className }: DescriptionListProps) {
  return (
    <dl className={cx(styles['description-list'], styles[`description-list--${layout}`], className)}>
      {items.map((item, index) => (
        <div key={item.key ?? index} className={styles['description-list__item']}>
          <dt className={styles['description-list__term']}>{item.term}</dt>
          <dd className={styles['description-list__detail']}>
            {item.detail === null || item.detail === undefined || item.detail === '' ? empty : item.detail}
          </dd>
        </div>
      ))}
    </dl>
  )
}
