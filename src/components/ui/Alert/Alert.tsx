import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cx } from '../cx'
import { Icon, type IconName } from '../Icon/Icon'
import styles from './alert.module.scss'

export type Tone = 'info' | 'success' | 'warning' | 'error'
export const TONE_ICONS: Record<Tone, IconName> = { info: 'info', success: 'success', warning: 'warning', error: 'error' }

type AlertProps = {
  tone: Tone
  title?: ReactNode
  children?: ReactNode
  /** Buttons or links under the message. */
  actions?: ReactNode
  /** Overrides the tone's icon. */
  icon?: IconName
  /** `shadow-raised`, for an alert floating over content (sticky conflicts). */
  raised?: boolean
  /**
   * Live-region role. Use `status` (polite) or `alert` (assertive) only when the message
   * appears in response to something the user did; a message present on page load needs none.
   * For form-level messages that change, prefer <LiveAlert>.
   */
  role?: 'status' | 'alert'
  className?: string
}

/** Soft banner: `feedback-X` text and icon on `feedback-X-subtle`. Icon + text, never color alone. */
export function Alert({ tone, title, children, actions, icon, raised = false, role, className }: AlertProps) {
  return (
    <div role={role} data-tone={tone} className={cx(styles.alert, styles[`alert--${tone}`], raised && styles['alert--raised'], className)}>
      <Icon name={icon ?? TONE_ICONS[tone]} className={styles.alert__icon} />
      <div className={styles.alert__body}>
        {title ? <p className={styles.alert__title}>{title}</p> : null}
        {children ? <div className={styles.alert__message}>{children}</div> : null}
        {actions ? <div className={styles.alert__actions}>{actions}</div> : null}
      </div>
    </div>
  )
}

/**
 * A whole banner that navigates («1 emergencia en espera» → the queue): same look as `Alert`,
 * plus a trailing chevron. The title and message are the link's accessible name.
 */
export function AlertLink({
  tone,
  title,
  children,
  icon,
  className,
  ...props
}: Omit<AlertProps, 'actions' | 'raised' | 'role'> & Omit<ComponentProps<typeof Link>, 'children' | 'className' | 'title'>) {
  return (
    <Link data-tone={tone} className={cx(styles.alert, styles[`alert--${tone}`], styles['alert--link'], className)} {...props}>
      <Icon name={icon ?? TONE_ICONS[tone]} className={styles.alert__icon} />
      <span className={styles.alert__body}>
        {title ? <span className={styles.alert__title}>{title}</span> : null}{' '}
        {children ? <span className={styles.alert__message}>{children}</span> : null}
      </span>
      <Icon name="chevron-right" className={styles.alert__chevron} />
    </Link>
  )
}

export type LiveAlertMessage = { tone: Tone; title?: ReactNode; message: ReactNode }

/**
 * Form-level message (saving, saved, conflict, error) announced exactly once. The polite
 * `role="status"` region is always rendered so non-error messages inserted into it are read;
 * errors go into a sibling `role="alert"` (never nested: some screen readers read nested
 * live regions twice).
 */
export function LiveAlert({
  alert,
  details,
  actions,
  className,
}: {
  alert: LiveAlertMessage | null
  /** Extra text under the message (a warning about the action, say). */
  details?: ReactNode
  /** Buttons or links only. */
  actions?: ReactNode
  className?: string
}) {
  const isError = alert?.tone === 'error'
  const content = alert ? (
    <Alert tone={alert.tone} title={alert.title} actions={actions}>
      {alert.message}
      {details}
    </Alert>
  ) : null
  return (
    <div className={className}>
      <div role="status" aria-atomic="true">
        {isError ? null : content}
      </div>
      {isError ? <div role="alert">{content}</div> : null}
    </div>
  )
}

type InlineMessageProps = {
  tone: Tone | 'neutral'
  children: ReactNode
  /** Hide the icon only when the text itself already says the tone. */
  icon?: IconName | false
  role?: 'status' | 'alert'
  id?: string
  className?: string
}

/** One line of toned text on the current surface (saved ✓, could not save ⚠). No background. */
export function InlineMessage({ tone, children, icon, role, id, className }: InlineMessageProps) {
  const iconName = icon === false ? null : (icon ?? (tone === 'neutral' ? null : TONE_ICONS[tone]))
  return (
    <p id={id} role={role} className={cx(styles.inline, styles[`inline--${tone}`], className)}>
      {iconName ? <Icon name={iconName} className={styles.alert__icon} /> : null}
      <span>{children}</span>
    </p>
  )
}

type ToastProps = {
  children: ReactNode
  /** Usually one text button: «Deshacer», «Restaurar». */
  action?: ReactNode
  tone?: 'neutral' | 'success'
  role?: 'status' | 'alert'
  className?: string
}

/** Short confirmation after an action, with an optional undo. Presentational: the caller owns timing and placement. */
export function Toast({ children, action, tone = 'neutral', role = 'status', className }: ToastProps) {
  return (
    <div role={role} className={cx(styles.toast, styles[`toast--${tone}`], className)}>
      {tone === 'success' ? <Icon name="success" className={styles.alert__icon} /> : null}
      <div className={styles.toast__message}>{children}</div>
      {action ? <div className={styles.toast__action}>{action}</div> : null}
    </div>
  )
}
