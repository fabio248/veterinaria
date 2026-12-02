import type { ReactNode } from 'react'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import styles from './description-list.module.scss'

/** A clinical flag on one value (out-of-range vital): always icon + text, never color alone. */
export type DescriptionAlert = {
  /** `warning`: needs attention · `error`: critical (clinical alerts only). */
  tone: 'warning' | 'error'
  /** What is wrong, read after the value («Fuera de rango»). */
  label: string
}

export type DescriptionItem = { term: ReactNode; detail: ReactNode; key?: string; alert?: DescriptionAlert }

type DescriptionListProps = {
  items: readonly DescriptionItem[]
  /**
   * - `stacked` (default): term above its value; values in a grid from tablet.
   * - `inline`: term and value on one row (short facts in sheets and side panels).
   * - `single`: term above its value, one column at every width (long text: SOAP notes).
   * - `tiles`: each pair in its own small bordered box, 2 per row on phones, more from tablet
   *   (patient facts, vital signs).
   */
  layout?: 'stacked' | 'inline' | 'single' | 'tiles'
  /** Shown for a null/undefined/empty detail. */
  empty?: ReactNode
  /** Accessible name of the list, when the surrounding heading doesn't already give one. */
  label?: string
  className?: string
}

/** Key/value facts: patient data, consultation meta, vital signs. */
export function DescriptionList({ items, layout = 'stacked', empty = '—', label, className }: DescriptionListProps) {
  return (
    <dl aria-label={label} className={cx(styles['description-list'], styles[`description-list--${layout}`], className)}>
      {items.map((item, index) => (
        <div
          key={item.key ?? index}
          className={cx(styles['description-list__item'], item.alert && styles[`description-list__item--${item.alert.tone}`])}
        >
          <dt className={styles['description-list__term']}>{item.term}</dt>
          <dd className={styles['description-list__detail']}>
            {item.detail === null || item.detail === undefined || item.detail === '' ? empty : item.detail}
            {item.alert ? (
              <span className={styles['description-list__alert']}>
                <Icon name={item.alert.tone === 'error' ? 'error' : 'warning'} />
                {item.alert.label}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}
