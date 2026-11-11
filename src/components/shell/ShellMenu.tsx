import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle'
import { shellCopy } from '@/i18n/es/shell'

import styles from './shell-menu.module.scss'

const MENU_ID = 'shell-menu'

/** «⋯» trigger. Lives in the brand header. */
export function ShellMenuButton() {
  return (
    <button
      type="button"
      popoverTarget={MENU_ID}
      aria-label={shellCopy.menuLabel}
      className={styles['shell-menu__button']}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['shell-menu__icon']}>
        <circle cx="5" cy="12" r="1.75" />
        <circle cx="12" cy="12" r="1.75" />
        <circle cx="19" cy="12" r="1.75" />
      </svg>
    </button>
  )
}

/**
 * Menu panel. Rendered outside the brand header so it keeps the regular
 * (non-inverted) focus ring and surface tokens.
 */
export function ShellMenuPanel() {
  return (
    <div id={MENU_ID} popover="auto" className={styles['shell-menu__panel']}>
      <p className={styles['shell-menu__label']}>{shellCopy.themeLabel}</p>
      <ThemeToggle />
    </div>
  )
}
