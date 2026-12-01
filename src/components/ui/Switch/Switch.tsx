'use client'

import type { ReactNode } from 'react'

import { cx } from '../cx'
import styles from './switch.module.scss'

type SwitchProps = {
  label: ReactNode
  /** Second line under the label. */
  description?: ReactNode
  /** Second line shown only while the switch is on (replaces `description`). */
  onDescription?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  name?: string
  /** `alert`: clinical alert styling while on (e.g. «Emergencia», triage rojo). */
  tone?: 'default' | 'alert'
  /** `card` (default): bordered 56px row · `plain`: label and track only. */
  appearance?: 'card' | 'plain'
}

/** On/off setting that applies immediately or with the form. A native checkbox with role="switch". */
export function Switch({
  label,
  description,
  onDescription,
  checked,
  onChange,
  disabled,
  name,
  tone = 'default',
  appearance = 'card',
}: SwitchProps) {
  const secondLine = checked && onDescription ? onDescription : description
  return (
    <label
      className={cx(
        styles.switch,
        styles[`switch--${appearance}`],
        tone === 'alert' && checked && styles['switch--alert'],
        disabled && styles['switch--disabled'],
      )}
    >
      <span className={styles.switch__text}>
        <span className={styles.switch__label}>{label}</span>
        {secondLine ? <span className={styles.switch__description}>{secondLine}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className={styles.switch__input}
      />
      <span className={styles.switch__track} aria-hidden="true">
        <span className={styles.switch__thumb} />
      </span>
    </label>
  )
}
