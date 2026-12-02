'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useId, useRef, useState, type ReactNode } from 'react'

import { Dialog, Icon } from '@/components/ui'
import { shellCopy } from '@/i18n/es/shell'

import { isActivePath, type ShellNavItem } from './nav'
import styles from './shell-tab-bar.module.scss'

type ShellTabBarProps = {
  /** Destinations this user may open (already filtered by permission). */
  items: ShellNavItem[]
  /** Account section of the «Más» sheet (who is signed in, theme, «Cerrar sesión»). */
  account: ReactNode
}

/**
 * Phone navigation: a bottom tab bar with the main destinations and a «Más» tab. «Más» opens a
 * bottom sheet (native modal <dialog>: focus trap, Escape, inert background) with the other
 * destinations and the account; closing it returns focus to the tab.
 */
export function ShellTabBar({ items, account }: ShellTabBarProps) {
  const pathname = usePathname()
  // Open only on the page it was opened from: following any link in the sheet (a destination,
  // «Cambiar contraseña») closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const moreRef = useRef<HTMLButtonElement>(null)

  const mainItems = items.filter((item) => item.group === 'main')
  const moreItems = items.filter((item) => item.group === 'admin')
  // «Más» looks current while one of its destinations is open (shape + color, like the tabs).
  const currentMoreItem = moreItems.find((item) => isActivePath(pathname, item.href))
  const moreCurrentId = useId()

  // The Dialog returns focus to «Más» (returnFocusRef) once it has really closed.
  const close = () => setOpenOn(null)

  return (
    <>
      <nav
        aria-label={shellCopy.navLabel}
        // Made inert by modal sheets (see SHELL_CHROME_SELECTOR).
        data-shell-chrome
        className={styles['tab-bar']}
      >
        <ul className={styles['tab-bar__list']}>
          {mainItems.map((item) => (
            <li key={item.href} className={styles['tab-bar__item']}>
              <Link
                href={item.href}
                aria-current={isActivePath(pathname, item.href) ? 'page' : undefined}
                className={styles['tab-bar__tab']}
              >
                <span className={styles['tab-bar__icon']}>
                  <Icon name={item.icon} />
                </span>
                {item.label}
              </Link>
            </li>
          ))}
          <li className={styles['tab-bar__item']}>
            <button
              ref={moreRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              // Same «current» cue for screen readers as the pill gives visually.
              aria-describedby={currentMoreItem ? moreCurrentId : undefined}
              data-current={currentMoreItem ? true : undefined}
              onClick={() => setOpenOn(pathname)}
              className={styles['tab-bar__tab']}
            >
              <span className={styles['tab-bar__icon']}>
                <Icon name="more" />
              </span>
              {shellCopy.more}
            </button>
            {/* Outside the button so it describes «Más» without changing its name. */}
            {currentMoreItem ? (
              <span id={moreCurrentId} className={styles['tab-bar__hidden']}>
                {shellCopy.moreCurrent(currentMoreItem.label)}
              </span>
            ) : null}
          </li>
        </ul>
      </nav>

      <Dialog open={open} onClose={close} title={shellCopy.more} placement="sheet" dismissible returnFocusRef={moreRef}>
        {moreItems.length > 0 ? (
          <nav aria-label={shellCopy.adminLabel}>
            <p className={styles['tab-bar__sheet-label']}>{shellCopy.adminLabel}</p>
            <ul className={styles['tab-bar__sheet-list']}>
              {moreItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActivePath(pathname, item.href) ? 'page' : undefined}
                    onClick={close}
                    className={styles['tab-bar__sheet-link']}
                  >
                    <Icon name={item.icon} />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {/* Divider only when it follows the destinations. */}
        <div className={moreItems.length > 0 ? styles['tab-bar__sheet-account'] : undefined}>{account}</div>
      </Dialog>
    </>
  )
}
