import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import styles from './button.module.scss'

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'text'
export type ButtonSize = 'sm' | 'md' | 'lg'

export type ButtonStyleProps = {
  /**
   * - `primary`: the one main action of a view or section.
   * - `secondary`: outlined, for the other actions next to a primary.
   * - `accent`: filled neutral secondary CTA (design system `action-secondary`). Rare.
   * - `ghost`: low emphasis, toolbars and destructive actions (never red: see design system).
   * - `text`: looks like a link; for inline or tertiary actions.
   */
  variant?: ButtonVariant
  /** `md` 48px (default) · `lg` 56px, the main action of a screen · `sm` 48px on touch, 36px with a mouse. */
  size?: ButtonSize
  /** Clinical alert text color (e.g. «Marcar emergencia»). Not for ordinary destructive actions. */
  tone?: 'default' | 'alert'
  fullWidth?: boolean
  /** Floating button with `shadow-raised` (sticky or prominent CTAs). */
  raised?: boolean
  iconStart?: IconName
  iconEnd?: IconName
}

/** Class names for a button look, for the rare element that can't be a Button or ButtonLink. */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  tone = 'default',
  fullWidth = false,
  raised = false,
  className,
}: ButtonStyleProps & { className?: string }) {
  return cx(
    styles.button,
    styles[`button--${variant}`],
    styles[`button--${size}`],
    tone === 'alert' && styles['button--alert'],
    fullWidth && styles['button--full'],
    raised && styles['button--raised'],
    className,
  )
}

function Content({ iconStart, iconEnd, children }: { iconStart?: IconName; iconEnd?: IconName; children: ReactNode }) {
  return (
    <>
      {iconStart ? <Icon name={iconStart} /> : null}
      {children}
      {iconEnd ? <Icon name={iconEnd} /> : null}
    </>
  )
}

type ButtonProps = ComponentProps<'button'> &
  ButtonStyleProps & {
    /** Disables the button and sets `aria-busy` while an action runs. Keep the label meaningful («Guardando…»). */
    loading?: boolean
  }

export function Button({
  variant,
  size,
  tone,
  fullWidth,
  raised,
  iconStart,
  iconEnd,
  loading = false,
  className,
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, tone, fullWidth, raised, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      <Content iconStart={iconStart} iconEnd={iconEnd}>
        {children}
      </Content>
    </button>
  )
}

type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyleProps

/** A navigation link that looks like a button. Use it when the action goes to another page. */
export function ButtonLink({
  variant,
  size,
  tone,
  fullWidth,
  raised,
  iconStart,
  iconEnd,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link className={buttonClassName({ variant, size, tone, fullWidth, raised, className })} {...props}>
      <Content iconStart={iconStart} iconEnd={iconEnd}>
        {children}
      </Content>
    </Link>
  )
}
