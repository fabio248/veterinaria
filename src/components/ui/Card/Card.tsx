import type { ComponentProps, ElementType, ReactNode } from 'react'

import { cx } from '../cx'
import styles from './card.module.scss'

type CardProps = {
  children: ReactNode
  /** `raised` (default): surface-card with a border · `recessed`: surface-subtle panel inside a page or card. */
  variant?: 'raised' | 'recessed'
  /** `sm` 12px · `md` 16px, 24px from tablet (default) · `lg` 24px, 32px from tablet. */
  padding?: 'none' | 'sm' | 'md' | 'lg'
  /** Rendered element. Use `section` with `aria-labelledby` for titled page sections. */
  as?: 'div' | 'section' | 'article' | 'aside'
  className?: string
} & Omit<ComponentProps<'div'>, 'children' | 'className'>

/** Container for a group of related content. */
export function Card({ children, variant = 'raised', padding = 'md', as = 'div', className, ...props }: CardProps) {
  const Tag = as as ElementType
  return (
    <Tag className={cx(styles.card, styles[`card--${variant}`], styles[`card--pad-${padding}`], className)} {...props}>
      {children}
    </Tag>
  )
}

/** Heading row of a Card: title, optional description and trailing actions. */
export function CardHeader({
  title,
  titleId,
  description,
  actions,
  level = 2,
  size = 'md',
}: {
  title: ReactNode
  titleId?: string
  description?: ReactNode
  actions?: ReactNode
  level?: 2 | 3
  /** `md` (default): section title · `sm`: small muted label over short content («Propietario»). */
  size?: 'md' | 'sm'
}) {
  const Heading = `h${level}` as const
  return (
    <div className={styles['card-header']}>
      <div className={styles['card-header__text']}>
        <Heading id={titleId} className={cx(styles['card-header__title'], size === 'sm' && styles['card-header__title--sm'])}>
          {title}
        </Heading>
        {description ? <p className={styles['card-header__description']}>{description}</p> : null}
      </div>
      {actions ? <div className={styles['card-header__actions']}>{actions}</div> : null}
    </div>
  )
}
