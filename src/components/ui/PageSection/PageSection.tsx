import { useId, type ReactNode } from 'react'

import { cx } from '../cx'
import styles from './page-section.module.scss'

type PageSectionProps = {
  /** Small heading above the content; also the section's accessible name. */
  title: ReactNode
  /** Short muted text at the end of the heading row («11 sistemas»). */
  meta?: ReactNode
  /** Heading level. */
  level?: 2 | 3
  children: ReactNode
  className?: string
}

/**
 * A titled page section without a card around it: small uppercase heading, then the content
 * (tiles, a list, a Card). Use a Card + CardHeader instead when the section is one container.
 */
export function PageSection({ title, meta, level = 2, children, className }: PageSectionProps) {
  const titleId = useId()
  const Heading = `h${level}` as const
  return (
    <section aria-labelledby={titleId} className={cx(styles['page-section'], className)}>
      <div className={styles['page-section__header']}>
        <Heading id={titleId} className={styles['page-section__title']}>
          {title}
        </Heading>
        {meta ? <span className={styles['page-section__meta']}>{meta}</span> : null}
      </div>
      {children}
    </section>
  )
}
