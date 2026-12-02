'use client'

import { useState, type ComponentProps } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import { useControlAria } from './Input'
import styles from './input.module.scss'

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type' | 'size'>

/**
 * Password input with a show/hide toggle. The toggle is a pressed/unpressed button with a
 * fixed name, so a screen reader hears «Mostrar contraseña, pulsado» instead of a label that
 * changes under the user. Put it inside a <Field>.
 */
export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false)
  const aria = useControlAria(props)
  return (
    <div className={styles.affix}>
      <input
        autoComplete="current-password"
        spellCheck={false}
        autoCapitalize="none"
        {...props}
        {...aria}
        type={visible ? 'text' : 'password'}
        className={cx(styles.control, styles['control--md'], styles['control--trailing-button'], className)}
      />
      <button
        type="button"
        className={styles['affix-button']}
        aria-label={uiCopy.showPassword}
        aria-pressed={visible}
        aria-controls={aria.id}
        onClick={() => setVisible((v) => !v)}
        disabled={props.disabled}
      >
        <Icon name={visible ? 'eye-off' : 'eye'} />
      </button>
    </div>
  )
}
