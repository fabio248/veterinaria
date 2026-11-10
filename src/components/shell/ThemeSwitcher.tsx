'use client'

import { useState } from 'react'

import { shellCopy, THEME_LABEL } from '@/i18n/es/shell'
import { THEME, THEME_COOKIE, THEME_COOKIE_MAX_AGE, themeAttribute, type Theme } from '@/lib/theme'

import styles from './theme-switcher.module.scss'

const OPTIONS: readonly Theme[] = [THEME.SYSTEM, THEME.LIGHT, THEME.DARK]

function applyTheme(theme: Theme) {
  const attribute = themeAttribute(theme)
  const root = document.documentElement
  if (attribute === undefined) {
    delete root.dataset.theme
  } else {
    root.dataset.theme = attribute
  }
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`
}

export function ThemeSwitcher({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setTheme] = useState(initialTheme)

  return (
    <fieldset className={styles['theme-switcher']}>
      <legend className={styles['theme-switcher__legend']}>{shellCopy.themeLabel}</legend>
      <div className={styles['theme-switcher__options']}>
        {OPTIONS.map((option) => (
          <label key={option} className={styles['theme-switcher__option']}>
            <input
              type="radio"
              name="theme"
              value={option}
              checked={theme === option}
              onChange={() => {
                setTheme(option)
                applyTheme(option)
              }}
              className={styles['theme-switcher__input']}
            />
            <span>{THEME_LABEL[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
