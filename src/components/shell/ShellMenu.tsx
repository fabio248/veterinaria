import Link from 'next/link'

import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle'
import { Button, IconButton } from '@/components/ui'
import { shellCopy } from '@/i18n/es/shell'
import { logout } from '@/lib/auth/actions'

import styles from './shell-menu.module.scss'

const MENU_ID = 'shell-menu'

export type ShellLink = { href: string; label: string }

/** «⋯» trigger. Lives in the brand header. */
export function ShellMenuButton() {
  return (
    <IconButton
      icon="more"
      label={shellCopy.menuLabel}
      variant="on-brand"
      popoverTarget={MENU_ID}
      className={styles['shell-menu__button']}
    />
  )
}

type ShellMenuPanelProps = {
  user: { name: string; roleName: string }
  adminLinks: ShellLink[]
}

/**
 * Menu panel: who is signed in, administration links (by permission), theme and
 * «Cerrar sesión». Rendered outside the brand header so it keeps the regular
 * (non-inverted) focus ring and surface tokens.
 */
export function ShellMenuPanel({ user, adminLinks }: ShellMenuPanelProps) {
  return (
    <div id={MENU_ID} popover="auto" className={styles['shell-menu__panel']}>
      <p className={styles['shell-menu__user']}>
        {user.name} <span className={styles['shell-menu__role']}>· {user.roleName}</span>
      </p>

      {adminLinks.length > 0 ? (
        <nav aria-label={shellCopy.adminLabel} className={styles['shell-menu__section']}>
          <p className={styles['shell-menu__label']}>{shellCopy.adminLabel}</p>
          <ul className={styles['shell-menu__links']}>
            {adminLinks.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={styles['shell-menu__link']}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <div className={styles['shell-menu__section']}>
        <p className={styles['shell-menu__label']}>{shellCopy.themeLabel}</p>
        <ThemeToggle />
      </div>

      <form action={logout} className={styles['shell-menu__section']}>
        <Button type="submit" variant="ghost" fullWidth>
          {shellCopy.logout}
        </Button>
      </form>
    </div>
  )
}
