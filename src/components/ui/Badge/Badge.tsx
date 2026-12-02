import type { ReactNode } from 'react'

import type { Tone } from '../Alert/Alert'
import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import styles from './badge.module.scss'

type BadgeProps = {
  children: ReactNode
  /** `neutral` (default) or a feedback tone. The text must say the status too: color is never alone. */
  tone?: Tone | 'neutral'
  /** `pill` (default): row tags, counts · `square`: record status next to a heading. */
  shape?: 'pill' | 'square'
  /** `soft` (default): feedback-X on feedback-X-subtle · `solid`: content-on-feedback on feedback-X. */
  emphasis?: 'soft' | 'solid'
  icon?: IconName
  className?: string
}

/** Short status or category label: «Emergencia», «Borrador», «Activo», «Nuevo». */
export function Badge({ children, tone = 'neutral', shape = 'pill', emphasis = 'soft', icon, className }: BadgeProps) {
  return (
    <span
      className={cx(
        styles.badge,
        styles[`badge--${shape}`],
        styles[`badge--${tone}`],
        emphasis === 'solid' && tone !== 'neutral' && styles['badge--solid'],
        className,
      )}
    >
      {icon ? <Icon name={icon} /> : null}
      {children}
    </span>
  )
}
