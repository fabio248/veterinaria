import Link from 'next/link'

import { shellCopy } from '@/i18n/es/shell'
import { ROUTES } from '@/lib/routes'
import type { Theme } from '@/lib/theme'

import styles from './app-shell.module.scss'
import { ShellMenuButton, ShellMenuPanel } from './ShellMenu'
import { ShellNav } from './ShellNav'

const MAIN_ID = 'contenido'

type AppShellProps = {
  theme: Theme
  children: React.ReactNode
}

/**
 * Mobile-first chrome: brand header + bottom tab bar on phones; from the tablet
 * breakpoint the tabs move into the header. One component tree, CSS-only adaptation.
 */
export function AppShell({ theme, children }: AppShellProps) {
  return (
    <div className={styles['app-shell']}>
      <a href={`#${MAIN_ID}`} className={styles['app-shell__skip']}>
        {shellCopy.skipToContent}
      </a>

      <header className={styles['app-shell__header']} data-surface="brand">
        <Link href={ROUTES.arrival} className={styles['app-shell__brand']}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['app-shell__brand-mark']}>
            <circle cx="7" cy="7.5" r="2" />
            <circle cx="12" cy="5.5" r="2" />
            <circle cx="17" cy="7.5" r="2" />
            <path d="M12 10.5c-3 0-5.5 2.2-5.5 5 0 1.9 1.4 3 3.1 3 1 0 1.6-.5 2.4-.5s1.4.5 2.4.5c1.7 0 3.1-1.1 3.1-3 0-2.8-2.5-5-5.5-5Z" />
          </svg>
          <span>{shellCopy.appShortName}</span>
        </Link>
        <ShellNav placement="top" />
        <ShellMenuButton />
      </header>

      <ShellMenuPanel theme={theme} />

      <main id={MAIN_ID} className={styles['app-shell__main']}>
        {children}
      </main>

      <ShellNav placement="bottom" />
    </div>
  )
}
