'use client'

import type { ComponentProps, Ref } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import { useControlAria, type ControlSize } from './Input'
import styles from './input.module.scss'

type SearchInputProps = Omit<ComponentProps<'input'>, 'type' | 'size' | 'value'> & {
  value: string
  /** Shows a clear button while there is text. Move focus back to the input after clearing. */
  onClear?: () => void
  clearLabel?: string
  /** `lg` 56px (default, the main search of a screen) · `md` 48px (filters). */
  size?: ControlSize
  ref?: Ref<HTMLInputElement>
}

/** Search box with a leading icon and an optional clear button. Put it inside a <Field> (hideLabel is fine). */
export function SearchInput({ value, onClear, clearLabel = uiCopy.clearSearch, size = 'lg', className, ...props }: SearchInputProps) {
  const aria = useControlAria(props)
  const clearable = Boolean(onClear && value)
  return (
    <div className={styles.affix}>
      <Icon name="search" className={styles['leading-icon']} />
      <input
        type="search"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        {...props}
        {...aria}
        value={value}
        className={cx(
          styles.control,
          styles[`control--${size}`],
          styles['control--search'],
          styles['control--leading-icon'],
          styles['control--trailing-button'],
          className,
        )}
      />
      {clearable ? (
        <button type="button" className={styles['affix-button']} aria-label={clearLabel} onClick={onClear}>
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  )
}
