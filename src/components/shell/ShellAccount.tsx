'use client'

import type { MouseEvent, ReactNode } from 'react'

import { cx } from '@/components/ui/cx'
import { shellCopy } from '@/i18n/es/shell'

import { initials } from './nav'
import styles from './shell-account.module.scss'

/** The account menu popover. Both avatar buttons (phone header, sidebar) open it. */
export const ACCOUNT_MENU_ID = 'shell-account-menu'

type ShellAccountButtonProps = {
  name: string
  className?: string
}

/** Round avatar with the user's initials; opens the account menu (theme, «Cerrar sesión»). */
export function ShellAccountButton({ name, className }: ShellAccountButtonProps) {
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
    </button>
  )
}

/**
 * Account menu: a native popover (light dismiss, Escape and focus return come from the browser).
 * Under the phone header's avatar; next to the sidebar's avatar from the tablet breakpoint.
 * Rendered outside the header and sidebar so it isn't made inert with them.
 */
export function ShellAccountPanel({ children }: { children: ReactNode }) {
  // A link in the menu («Cambiar contraseña») navigates without a click outside: close it on the click.
  const closeOnLinkClick = (event: MouseEvent<HTMLDivElement>) => {
    const panel = event.currentTarget
    if ((event.target as Element).closest('a[href]') && panel.matches(':popover-open')) panel.hidePopover()
  }

  return (
    // The panel isn't interactive itself: it only sees the clicks of the links inside it.
    <div id={ACCOUNT_MENU_ID} popover="auto" onClick={closeOnLinkClick} className={styles['shell-account__panel']}>
      {children}
    </div>
  )
}
