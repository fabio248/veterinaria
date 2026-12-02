'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useId } from 'react'

import { Icon, IconButton } from '@/components/ui'
import { shellCopy } from '@/i18n/es/shell'
import { ROUTES } from '@/lib/routes'

import { ShellAccountButton } from './ShellAccount'
import { BrandMark } from './BrandMark'
import { isActivePath, type ShellNavItem } from './nav'
import { useShellSidebar } from './ShellFrame'
import styles from './shell-sidebar.module.scss'

type ShellSidebarProps = {
  /** Destinations this user may open (already filtered by permission). */
  items: ShellNavItem[]
  user: { name: string; roleName: string }
}

/**
 * Tablet and desktop navigation. Tablets get the icon rail (72px); from the desktop breakpoint
 * the user chooses expanded (248px, icon + label) or collapsed (rail), remembered per user.
 * Labels stay in the DOM when collapsed (visually hidden), so every link keeps its name.
 */
export function ShellSidebar({ items, user }: ShellSidebarProps) {
  const pathname = usePathname()
  const { state, toggle } = useShellSidebar()
  const collapsed = state === 'collapsed'
  const navId = useId()
  const adminLabelId = useId()

  const mainItems = items.filter((item) => item.group === 'main')
  const adminItems = items.filter((item) => item.group === 'admin')

  const renderLink = (item: ShellNavItem) => {
    const active = isActivePath(pathname, item.href)
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? 'page' : undefined}
          // Tooltip for the icon-only rail. Always set: tablets show the rail whatever the saved
          // state. The accessible name still comes from the label.
          title={item.label}
          className={styles['shell-sidebar__link']}
        >
          <Icon name={item.icon} className={styles['shell-sidebar__icon']} />
          <span className={styles['shell-sidebar__label']}>{item.label}</span>
        </Link>
      </li>
    )
  }

  return (
    // Made inert by modal sheets (see SHELL_CHROME_SELECTOR).
    <div className={styles['shell-sidebar']} data-shell-chrome>
      <div className={styles['shell-sidebar__top']}>
        <Link href={ROUTES.arrival} className={styles['shell-sidebar__brand']}>
          <BrandMark className={styles['shell-sidebar__mark']} />
          <span className={styles['shell-sidebar__label']}>{shellCopy.appShortName}</span>
        </Link>
        <IconButton
          icon="sidebar"
          label={collapsed ? shellCopy.expandSidebar : shellCopy.collapseSidebar}
          aria-expanded={!collapsed}
          aria-controls={navId}
          onClick={toggle}
          className={styles['shell-sidebar__toggle']}
        />
      </div>

      <nav id={navId} aria-label={shellCopy.navLabel} className={styles['shell-sidebar__nav']}>
        <ul className={styles['shell-sidebar__list']}>{mainItems.map(renderLink)}</ul>
        {adminItems.length > 0 ? (
          <>
            <p id={adminLabelId} className={styles['shell-sidebar__group-label']}>
              {shellCopy.adminLabel}
            </p>
            <ul aria-labelledby={adminLabelId} className={styles['shell-sidebar__list']}>
              {adminItems.map(renderLink)}
            </ul>
          </>
        ) : null}
      </nav>

      <div className={styles['shell-sidebar__account']}>
        <ShellAccountButton name={user.name} className={styles['shell-sidebar__account-button']}>
          <span className={styles['shell-sidebar__account-text']}>
            <span className={styles['shell-sidebar__account-name']}>{user.name}</span>
            <span className={styles['shell-sidebar__account-role']}>{user.roleName}</span>
          </span>
        </ShellAccountButton>
      </div>
    </div>
  )
}
