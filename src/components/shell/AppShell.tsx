import Link from 'next/link'

import { shellCopy } from '@/i18n/es/shell'
import { ROUTES } from '@/lib/routes'

import styles from './app-shell.module.scss'
import { BrandMark } from './BrandMark'
import { ShellAccountButton, ShellAccountPanel } from './ShellAccount'
import { ShellAccountDetails } from './ShellAccountDetails'
import { ShellFrame } from './ShellFrame'
import { ShellSidebar } from './ShellSidebar'
import { ShellTabBar } from './ShellTabBar'
import type { ShellNavItem } from './nav'
import type { SidebarState } from './sidebar-cookie'

const MAIN_ID = 'contenido'

type AppShellProps = {
  /** The signed-in user, shown in the account menu and the sidebar. */
  user: { name: string; roleName: string }
  /** Destinations this user may open (already filtered by permission; see buildShellNav). */
  navItems: ShellNavItem[]
  /** Sidebar state read from the per-user cookie, so the first render is already right. */
  sidebarState: SidebarState
  sidebarCookieName: string
  children: React.ReactNode
}

/**
 * Mobile-first chrome on neutral surfaces. Phones: header (brand + account) and a bottom tab bar
 * with «Más». Tablets: an icon rail on the left. Desktop: a sidebar the user can expand (icon +
 * label) or collapse (rail). One component tree, CSS-only adaptation.
 */
export function AppShell({ user, navItems, sidebarState, sidebarCookieName, children }: AppShellProps) {
  const account = <ShellAccountDetails user={user} />

  return (
    <ShellFrame initialSidebarState={sidebarState} sidebarCookieName={sidebarCookieName} className={styles['app-shell']}>
      <a href={`#${MAIN_ID}`} className={styles['app-shell__skip']} data-shell-chrome>
        {shellCopy.skipToContent}
      </a>

      <header className={styles['app-shell__header']} data-shell-chrome>
        <Link href={ROUTES.arrival} className={styles['app-shell__brand']}>
          <BrandMark className={styles['app-shell__brand-mark']} />
          <span>{shellCopy.appShortName}</span>
        </Link>
        <ShellAccountButton name={user.name} />
      </header>

      <ShellSidebar items={navItems} user={user} />

      <ShellAccountPanel>{account}</ShellAccountPanel>

      <main id={MAIN_ID} className={styles['app-shell__main']}>
        {children}
      </main>

      <ShellTabBar items={navItems} account={account} />
    </ShellFrame>
  )
}
