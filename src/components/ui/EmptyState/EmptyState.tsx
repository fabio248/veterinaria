import type { ReactNode } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { TONE_ICONS, type Tone } from '../Alert/Alert'
import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import styles from './empty-state.module.scss'

type EmptyStateProps = {
  title: ReactNode
  description?: ReactNode
  /** Usually one Button or ButtonLink. */
  action?: ReactNode
  /** `neutral` (default) for «nothing here yet»; a tone for not found / no access / failed. */
  tone?: Tone | 'neutral'
  icon?: IconName
  /** `card` (default): bordered box · `plain`: no box, inside a list or card that already has one. */
  appearance?: 'card' | 'plain'
  /** Heading level of the title. */
  level?: 2 | 3
  role?: 'status' | 'alert'
  className?: string
}

/** A whole region with nothing to show: empty list, no results, not found, no access, failed to load. */
export function EmptyState({
  title,
  description,
  action,
  tone = 'neutral',
  icon,
  appearance = 'card',
  level = 2,
  role,
  className,
}: EmptyStateProps) {
  const Heading = `h${level}` as const
  const iconName = icon ?? (tone === 'neutral' ? 'info' : TONE_ICONS[tone])
  return (
    <div role={role} className={cx(styles['empty-state'], styles[`empty-state--${appearance}`], className)}>
      <span className={cx(styles['empty-state__icon'], styles[`empty-state__icon--${tone}`])}>
        <Icon name={iconName} />
      </span>
      <Heading className={styles['empty-state__title']}>{title}</Heading>
      {description ? <div className={styles['empty-state__description']}>{description}</div> : null}
      {action ? <div className={styles['empty-state__action']}>{action}</div> : null}
    </div>
  )
}

/** Placeholder block while content loads. Decorative: pair it with a status text (see LoadingState). */
export function Skeleton({ height = 56, width = '100%', className }: { height?: number | string; width?: number | string; className?: string }) {
  return <span aria-hidden="true" className={cx(styles.skeleton, className)} style={{ height, width }} />
}

/** Loading message for a page or region, announced politely, with optional skeleton rows. */
export function LoadingState({ label = uiCopy.loading, rows = 0 }: { label?: ReactNode; rows?: number }) {
  return (
    <div className={styles['loading-state']}>
      <p role="status" className={styles['loading-state__label']}>
        <Icon name="clock" />
        {label}
      </p>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} />
      ))}
    </div>
  )
}
