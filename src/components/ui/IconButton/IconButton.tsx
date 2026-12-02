import Link from 'next/link'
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
   * - `tint`: square, `content-link` on `surface-brand-subtle`: a row's own quick action («+»).
   */
  variant?: 'plain' | 'outlined' | 'on-brand' | 'tint'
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

type IconButtonLinkProps = Omit<ComponentProps<typeof Link>, 'children' | 'aria-label'> &
  Pick<IconButtonProps, 'icon' | 'label' | 'variant' | 'size'>

/** An icon-only link («Agregar a Canela a la cola»). Same looks as IconButton; `label` is required. */
export function IconButtonLink({ icon, label, variant = 'plain', size = 'md', className, ...props }: IconButtonLinkProps) {
  return (
    <Link
      aria-label={label}
      className={cx(styles['icon-button'], styles[`icon-button--${variant}`], styles[`icon-button--${size}`], className)}
      {...props}
    >
      <Icon name={icon} />
    </Link>
  )
}
