import { useId, type InputHTMLAttributes } from 'react'

import { formCopy } from '@/i18n/es/form'

import styles from './text-field.module.scss'

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  label: string
  /** Shown under the label; replaced by the error when there is one. */
  hint?: React.ReactNode
  error?: string
  /** Marks the label «(opcional)» when false. */
  required?: boolean
  /** Extra content after the input (e.g. a status line). */
  trailing?: React.ReactNode
}

export function TextField({ label, hint, error, required = false, trailing, id, ...inputProps }: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const describedBy = `${inputId}-desc`

  return (
    <div className={styles['text-field']}>
      <label htmlFor={inputId} className={styles['text-field__label']}>
        {label}
        {required ? null : <span className={styles['text-field__optional']}> {formCopy.optional}</span>}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? describedBy : undefined}
        aria-required={required || undefined}
        className={`${styles['text-field__input']} ${error ? styles['text-field__input--invalid'] : ''}`}
        {...inputProps}
      />
      {trailing}
      {error ? (
        <p id={describedBy} className={styles['text-field__error']}>
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className={styles['text-field__hint']}>
          {hint}
        </p>
      ) : null}
    </div>
  )
}
