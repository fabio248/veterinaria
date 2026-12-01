'use client'

import { createContext, useContext, useId, type ReactNode } from 'react'

import { formCopy } from '@/i18n/es/form'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import styles from './field.module.scss'

export type FieldErrors = string | readonly string[] | undefined

type FieldContextValue = {
  id: string
  /** Space-separated ids for aria-describedby (requirement, hint, error), or undefined. */
  describedBy: string | undefined
  invalid: boolean
  required: boolean
}

const FieldContext = createContext<FieldContextValue | null>(null)

/** Wiring for a control inside a <Field>: id, aria-describedby, aria-invalid. Null outside a Field. */
export function useFieldControl() {
  return useContext(FieldContext)
}

/** Joins ids for aria-describedby, skipping empty ones. */
export function joinIds(...ids: unknown[]) {
  const joined = ids.filter((id): id is string => typeof id === 'string' && id !== '').join(' ')
  return joined || undefined
}

export function errorList(errors: FieldErrors): readonly string[] {
  if (!errors) return []
  return typeof errors === 'string' ? [errors] : errors
}

type FieldProps = {
  label: ReactNode
  children: ReactNode
  /** Help text under the control. Stays visible when there is an error. */
  hint?: ReactNode
  error?: FieldErrors
  /** Adds «(opcional)» to the label. Prefer marking the few optional fields over the many required ones. */
  optional?: boolean
  /** Sets aria-required on the control. Visible marking is `optional` or `requirement`. */
  required?: boolean
  /** Short note next to the label, read with the control (e.g. «Obligatorio para cerrar»). */
  requirement?: ReactNode
  /** Visually hides the label (it stays the accessible name). Only when the context makes it obvious. */
  hideLabel?: boolean
  /** Id of the control (set it here, not on the control: the control takes the Field's id). Generated when omitted. */
  id?: string
  /**
   * `stacked` (default): label above the control · `row`: from desktop width, label and control
   * on one line (compact numeric rows: vital signs); stacked on phones and tablets.
   */
  layout?: 'stacked' | 'row'
  className?: string
}

/**
 * Label, hint and error around one form control (Input, PasswordInput, Textarea, Select,
 * SearchInput). The control picks up its id, aria-describedby and aria-invalid from here.
 */
export function Field({
  label,
  children,
  hint,
  error,
  optional = false,
  required = false,
  requirement,
  hideLabel = false,
  id,
  layout = 'stacked',
  className,
}: FieldProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const errors = errorList(error)
  const invalid = errors.length > 0
  const ids = {
    requirement: `${controlId}-requirement`,
    hint: `${controlId}-hint`,
    error: `${controlId}-error`,
  }

  return (
    <div className={cx(styles.field, layout === 'row' && styles['field--row'], className)}>
      <div className={cx(styles['field__label-row'], hideLabel && styles['field__label-row--hidden'])}>
        <label htmlFor={controlId} className={styles.field__label}>
          {label}
          {optional ? <>{' '}<span className={styles.field__optional}>{formCopy.optional}</span></> : null}
        </label>
        {requirement ? (
          <span id={ids.requirement} className={styles.field__requirement}>
            {requirement}
          </span>
        ) : null}
      </div>
      <FieldContext.Provider
        value={{
          id: controlId,
          describedBy: joinIds(requirement && ids.requirement, hint && ids.hint, invalid && ids.error),
          invalid,
          required,
        }}
      >
        {children}
      </FieldContext.Provider>
      {hint ? (
        <p id={ids.hint} className={styles.field__hint}>
          {hint}
        </p>
      ) : null}
      <FieldError id={ids.error} errors={errors} />
    </div>
  )
}

/**
 * Inline validation message: icon + text, never color alone. Not a live region: a
 * form-level Alert announces that there are errors; each message is read with its field.
 */
export function FieldError({ id, errors }: { id?: string; errors: FieldErrors }) {
  const messages = errorList(errors)
  if (messages.length === 0) return null
  return (
    <p id={id} className={styles.field__error}>
      <Icon name="warning" className={styles['field__error-icon']} />
      <span>{messages.join(' ')}</span>
    </p>
  )
}
