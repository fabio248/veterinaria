import type { CSSProperties, ReactNode } from 'react'

import { cx } from '../cx'
import styles from './stat-group.module.scss'

export type Stat = {
  /** What the number counts («En espera»). Read before the value by screen readers. */
  label: string
  value: ReactNode
}

type StatGroupProps = {
  stats: Stat[]
  /** Small heading above the numbers («Hoy en la clínica»). */
  title?: ReactNode
  titleId?: string
  /** Heading level of the title. */
  level?: 2 | 3
  /** A line under the numbers, after a divider («Espera más larga: 38 min»). */
  footer?: ReactNode
  className?: string
}

/**
 * A row of big numbers with their labels (a description list), for at-a-glance counts.
 * Put it inside a `Card`. Numbers are neutral text: a count that is an alert belongs in an `Alert`.
 */
export function StatGroup({ stats, title, titleId, level = 2, footer, className }: StatGroupProps) {
  const Heading = `h${level}` as const
  return (
    <div className={cx(styles['stat-group'], className)}>
      {title ? (
        <Heading id={titleId} className={styles['stat-group__title']}>
          {title}
        </Heading>
      ) : null}
      <dl className={styles['stat-group__list']} style={{ '--stat-columns': stats.length } as CSSProperties}>
        {stats.map((stat) => (
          <div key={stat.label} className={styles['stat-group__item']}>
            <dt className={styles['stat-group__label']}>{stat.label}</dt>
            <dd className={styles['stat-group__value']}>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {footer ? <div className={styles['stat-group__footer']}>{footer}</div> : null}
    </div>
  )
}
