'use client'

import { useState, type ReactNode } from 'react'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import styles from './disclosure.module.scss'

type DisclosureProps = {
  /** Visible title, rendered as a heading inside the summary. */
  title: ReactNode
  /** Short trailing text on the summary line («Opcional», «Con datos»). */
  meta?: ReactNode
  /** One line under the title, visible while collapsed. */
  description?: ReactNode
  children: ReactNode
  /** Open on first render (e.g. the section already has data). The user toggles it afterwards. */
  defaultOpen?: boolean
  /** Heading level of the title. */
  level?: 2 | 3
  className?: string
}

/**
 * A card-shaped section that starts collapsed: native <details>/<summary>, so Enter and Space
 * toggle it, screen readers announce expanded / collapsed, and the global focus ring applies.
 * The content stays mounted while closed, so typed values are never lost.
 */
export function Disclosure({ title, meta, description, children, defaultOpen = false, level = 2, className }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen)
  const Heading = `h${level}` as const
  return (
    <details className={cx(styles.disclosure, className)} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={styles.disclosure__summary}>
        <Icon name="chevron-right" className={styles.disclosure__chevron} />
        <span className={styles.disclosure__text}>
          <Heading className={styles.disclosure__title}>{title}</Heading>
          {description ? <span className={styles.disclosure__description}>{description}</span> : null}
        </span>
        {meta ? <span className={styles.disclosure__meta}>{meta}</span> : null}
      </summary>
      <div className={styles.disclosure__body}>{children}</div>
    </details>
  )
}
