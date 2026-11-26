'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { useQueueHref } from '@/hooks/useQueueHref'
import { shellCopy } from '@/i18n/es/shell'
import { ROUTES } from '@/lib/routes'

import styles from './shell-nav.module.scss'

const ARRIVAL_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['shell-nav__icon']}>
    <circle cx="10" cy="8" r="4" />
    <path d="M3 21v-1a6 6 0 0 1 6-6h2" />
    <path d="M18 14v6M15 17h6" />
  </svg>
)

const QUEUE_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['shell-nav__icon']}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1.5" />
    <circle cx="4.5" cy="12" r="1.5" />
    <circle cx="4.5" cy="18" r="1.5" />
  </svg>
)

const ITEMS = [
  { href: ROUTES.arrival, label: shellCopy.nav.arrival, icon: ARRIVAL_ICON },
  { href: ROUTES.queue, label: shellCopy.nav.queue, icon: QUEUE_ICON },
] as const

type ShellNavProps = {
  /** `bottom`: phone tab bar. `top`: inline in the header from the tablet breakpoint up. */
  placement: 'top' | 'bottom'
}

export function ShellNav({ placement }: ShellNavProps) {
  const pathname = usePathname()
  // «Cola» reopens the view the user left (e.g. «Atendidos»), not the default one.
  const queueHref = useQueueHref()

  return (
    <nav
      aria-label={shellCopy.navLabel}
      // Made inert by modal sheets (see SHELL_CHROME_SELECTOR).
      data-shell-chrome
      className={`${styles['shell-nav']} ${styles[`shell-nav--${placement}`]}`}
    >
      <ul className={styles['shell-nav__list']}>
        {ITEMS.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`)
          return (
            <li key={item.href} className={styles['shell-nav__item']}>
              <Link
                href={item.href === ROUTES.queue ? queueHref : item.href}
                aria-current={isActive ? 'page' : undefined}
                className={styles['shell-nav__link']}
              >
                {item.icon}
                <span className={styles['shell-nav__label']}>{item.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
