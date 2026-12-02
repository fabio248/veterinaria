import type { ReactNode } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { TONE_ICONS, type Tone } from '../Alert/Alert'
import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import { Skeleton, SkeletonRegion } from '../Skeleton/Skeleton'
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

/**
 * Loading message for a small region, shown (not only announced), with optional skeleton rows. For
 * a whole screen, use the skeleton layouts in a `SkeletonRegion` instead (see `loading.tsx` files).
 */
export function LoadingState({ label = uiCopy.loading, rows = 0 }: { label?: ReactNode; rows?: number }) {
  return (
    <SkeletonRegion showLabel label={<><Icon name="clock" />{label}</>} className={styles['loading-state']}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} />
      ))}
    </SkeletonRegion>
  )
}
