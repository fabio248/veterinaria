'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ReactNode } from 'react'

import { cx } from '@/components/ui/cx'
import { shellCopy } from '@/i18n/es/shell'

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
 * Under the phone header's avatar; above the sidebar's account button from the tablet breakpoint.
 * Rendered outside the header and sidebar so it isn't made inert with them.
 */
export function ShellAccountPanel({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const panelRef = useRef<HTMLDivElement>(null)
  // A link in the menu («Cambiar contraseña») navigates without a click outside: close it then.
  useEffect(() => {
    const panel = panelRef.current
    if (panel?.matches(':popover-open')) panel.hidePopover()
  }, [pathname])

  return (
    <div ref={panelRef} id={ACCOUNT_MENU_ID} popover="auto" className={styles['shell-account__panel']}>
      {children}
    </div>
  )
}
