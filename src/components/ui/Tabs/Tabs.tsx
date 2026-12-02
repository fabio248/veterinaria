import Link from 'next/link'
import type { ReactNode } from 'react'

import { cx } from '../cx'
import styles from './tabs.module.scss'

type Option<T extends string> = { value: T; label: ReactNode; count?: number }

type SegmentedControlProps<T extends string> = {
  /** Accessible name of the group. */
  label: string
  options: readonly Option<T>[]
  /** Selected option; null while unknown (e.g. before hydration), so none is pressed. */
  value: T | null
  onChange: (value: T) => void
  /**
   * Makes the options filters that can be turned off: pressing the selected one calls this
   * (e.g. back to «all») instead of `onChange`.
   */
  onClear?: () => void
  /**
   * `pills` (default): separate rounded buttons · `segmented`: joined, for 2–3 short settings ·
   * `stats`: equal tiles in a recessed track with a large count over the label, for 2–4 views
   * that each show a count («4 En espera»). The label stays first in the accessible name.
   */
  appearance?: 'pills' | 'segmented' | 'stats'
  className?: string
}

/**
 * Switches a view or setting on the same page: toggle buttons with aria-pressed.
 * Selected is shown by fill and weight, not color alone.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  onClear,
  appearance = 'pills',
  className,
}: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className={cx(styles.tabs, styles[`tabs--${appearance}`], className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => (onClear && option.value === value ? onClear() : onChange(option.value))}
          className={styles.tabs__item}
        >
          <span className={styles.tabs__label}>{option.label}</span>
          {option.count !== undefined ? <> <span className={styles.tabs__count}>{option.count}</span></> : null}
        </button>
      ))}
    </div>
  )
}

type TabNavProps = {
  label: string
  items: readonly { href: string; label: ReactNode; current: boolean; count?: number }[]
  className?: string
}

/** Filter or section links that change the URL (aria-current="page" on the active one). */
export function TabNav({ label, items, className }: TabNavProps) {
  return (
    <nav aria-label={label} className={cx(styles.tabs, styles['tabs--pills'], className)}>
      {items.map((item) => (
        <Link key={item.href} href={item.href} aria-current={item.current ? 'page' : undefined} className={styles.tabs__item}>
          {item.label}
          {item.count !== undefined ? <span className={styles.tabs__count}>{item.count}</span> : null}
        </Link>
      ))}
    </nav>
  )
}
