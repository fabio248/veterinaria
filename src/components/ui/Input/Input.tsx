'use client'

import { useId, type ComponentProps, type ReactNode } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { joinIds, useFieldControl } from '../Field/Field'
import { Icon } from '../Icon/Icon'
import styles from './input.module.scss'

export type ControlSize = 'md' | 'lg'

type AriaProps = {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: ComponentProps<'input'>['aria-invalid']
  'aria-required'?: ComponentProps<'input'>['aria-required']
}

/**
 * Merges a control's own aria props with the wiring of the surrounding <Field>. `before` ids are
 * read first (a unit belongs with the value: «Peso, en kilogramos»), `after` ids last (a counter).
 */
export function useControlAria(props: AriaProps, extra: { before?: string; after?: string } = {}) {
  const field = useFieldControl()
  return {
    // Inside a Field the label points at the Field's id, so it wins: pass `id` to <Field>.
    id: field?.id ?? props.id,
    'aria-describedby': joinIds(extra.before, field?.describedBy, props['aria-describedby'], extra.after),
    'aria-invalid': props['aria-invalid'] ?? (field?.invalid || undefined),
    'aria-required': props['aria-required'] ?? (field?.required || undefined),
  }
}

type InputProps = Omit<ComponentProps<'input'>, 'size'> & {
  /** `md` 48px (default) · `lg` 56px (search bars, the one field of a screen). */
  size?: ControlSize
  /** Fixed unit after the value, e.g. «kg», «°C». */
  suffix?: ReactNode
  /** The unit as read aloud («en kilogramos»). Required with `suffix` when it is an abbreviation. */
  suffixLabel?: string
}

/** Single-line text input. Put it inside a <Field> for its label, hint and error. */
export function Input({ size = 'md', suffix, suffixLabel, className, ...props }: InputProps) {
  const suffixId = useId()
  const aria = useControlAria(props, { before: suffix ? suffixId : undefined })
  const input = (
    <input
      {...props}
      {...aria}
      className={cx(styles.control, styles[`control--${size}`], suffix ? styles['control--with-suffix'] : undefined, className)}
    />
  )
  if (!suffix) return input
  return (
    <div className={styles.group}>
      {input}
      <span id={suffixId} className={styles.suffix}>
        <span aria-hidden={suffixLabel ? true : undefined}>{suffix}</span>
        {suffixLabel ? <span className={styles['visually-hidden']}>{suffixLabel}</span> : null}
      </span>
    </div>
  )
}

type TextareaProps = ComponentProps<'textarea'> & {
  /** Shows «N de MAX caracteres» under the field. Needs `maxLength` and a controlled string `value`. */
  showCount?: boolean
}

const numberFormat = new Intl.NumberFormat('es-SV')

/** Multi-line text. Put it inside a <Field>. */
export function Textarea({ showCount = false, className, rows = 4, ...props }: TextareaProps) {
  const counterId = useId()
  const counted = showCount && props.maxLength !== undefined && typeof props.value === 'string'
  const aria = useControlAria(props, { after: counted ? counterId : undefined })
  return (
    <>
      <textarea {...props} {...aria} rows={rows} className={cx(styles.control, styles['control--textarea'], className)} />
      {counted ? (
        <p id={counterId} className={styles.counter}>
          {uiCopy.characters(
            numberFormat.format(Array.from(props.value as string).length),
            numberFormat.format(props.maxLength!),
          )}
        </p>
      ) : null}
    </>
  )
}

type SelectProps = Omit<ComponentProps<'select'>, 'size'> & { size?: ControlSize }

/** Native select with the app's control styling. Put it inside a <Field>. */
export function Select({ size = 'md', className, children, ...props }: SelectProps) {
  const aria = useControlAria(props)
  return (
    <div className={styles['select-wrap']}>
      <select {...props} {...aria} className={cx(styles.control, styles[`control--${size}`], styles['control--select'], className)}>
        {children}
      </select>
      <Icon name="chevron-down" className={styles['select-icon']} />
    </div>
  )
}
