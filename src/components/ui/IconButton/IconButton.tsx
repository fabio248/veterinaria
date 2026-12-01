import type { ComponentProps } from 'react'

import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import styles from './icon-button.module.scss'

type IconButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-label'> & {
  icon: IconName
  /** Required accessible name (aria-label): an icon alone says nothing to a screen reader. */
  label: string
  /**
   * - `plain`: round, no border (close, clear, menu).
   * - `outlined`: square with a border (row toolbars: move up/down, remove).
   * - `on-brand`: plain, for the brand header (`surface-brand`, `data-surface="brand"`).
   */
  variant?: 'plain' | 'outlined' | 'on-brand'
  /** `md` 48px (default) · `sm` 48px on touch, 36px with a mouse. */
  size?: 'sm' | 'md'
}

/** A button whose only content is an icon. Always has an accessible name. */
export function IconButton({ icon, label, variant = 'plain', size = 'md', className, type = 'button', ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cx(styles['icon-button'], styles[`icon-button--${variant}`], styles[`icon-button--${size}`], className)}
      {...props}
    >
      <Icon name={icon} />
    </button>
  )
}
