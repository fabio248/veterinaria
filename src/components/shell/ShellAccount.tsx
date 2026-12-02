'use client'

import type { ReactNode } from 'react'

import { cx } from '@/components/ui/cx'
import { shellCopy } from '@/i18n/es/shell'
import { focusFirst } from '@/lib/dom/focus-trap'

import { initials } from './nav'
import styles from './shell-account.module.scss'

/** The account menu popover. Both avatar buttons (phone header, sidebar) open it. */
export const ACCOUNT_MENU_ID = 'shell-account-menu'

type ShellAccountButtonProps = {
  name: string
  className?: string
  /** Shown next to the avatar, inside the same button (the sidebar's name and role). */
  children?: ReactNode
}

/**
 * Round avatar with the user's initials; opens the account menu (theme, «Cerrar sesión»).
 * With `children` the whole row (avatar + text) is the button.
 */
export function ShellAccountButton({ name, className, children }: ShellAccountButtonProps) {
  return (
    <button
      type="button"
      popoverTarget={ACCOUNT_MENU_ID}
      aria-label={shellCopy.accountLabel(name)}
      className={cx(styles['shell-account__button'], className)}
    >
      <span aria-hidden="true" className={styles['shell-account__avatar']}>
        {initials(name)}
      </span>
      {children}
    </button>
  )
}

/**
 * Account menu: a native popover (light dismiss, Escape and focus return come from the browser).
 * Opening it moves focus to its first control. It is non-modal, so it doesn't trap focus: tabbing
 * out of it closes it, like a menu, and so does following a link in it («Cambiar contraseña»).
 * Under the phone header's avatar; above the sidebar's account button from the tablet breakpoint.
 * Rendered outside the header and sidebar so it isn't made inert with them.
 */
export function ShellAccountPanel({ children }: { children: ReactNode }) {
  return (
    <div
      id={ACCOUNT_MENU_ID}
      popover="auto"
      tabIndex={-1}
      className={styles['shell-account__panel']}
      onToggle={(event) => {
        // The browser leaves focus on the avatar button: move it into the menu.
        if (event.newState === 'open') focusFirst(event.currentTarget)
      }}
      onBlur={(event) => {
        // Tab (or a click on another control) moved focus out: close it. Left to the browser: a null
        // relatedTarget (window blur, click on a non-focusable spot: light dismiss) and the avatar
        // buttons, whose own click toggles the menu.
        const panel = event.currentTarget
        const next = event.relatedTarget
        if (!(next instanceof Element) || panel.contains(next)) return
        if (next.closest(`[popovertarget="${ACCOUNT_MENU_ID}"]`)) return
        if (panel.matches(':popover-open')) panel.hidePopover()
      }}
      onClick={(event) => {
        // A link navigates client-side, with no click outside to light-dismiss the menu.
        const panel = event.currentTarget
        if (event.target instanceof Element && event.target.closest('a[href]') && panel.matches(':popover-open')) {
          panel.hidePopover()
        }
      }}
    >
      {children}
    </div>
  )
}
