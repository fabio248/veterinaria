'use client'

import { useId, type ComponentProps, type ReactNode } from 'react'

import { formCopy } from '@/i18n/es/form'

import { cx } from '../cx'
import { FieldError, errorList, joinIds, type FieldErrors } from '../Field/Field'
import styles from './choice.module.scss'

type ChoiceProps = Omit<ComponentProps<'input'>, 'type' | 'children' | 'size'> & {
  type: 'checkbox' | 'radio'
  label: ReactNode
  /** Second line under the label (tile only). */
  description?: ReactNode
  /**
   * - `tile`: bordered box with the native control visible (default; long labels, forms).
   * - `chip`: pill that fills when checked, control hidden (short options picked by thumb).
   * - `plain`: control and label only (dense settings, builder toolbars).
   * - `row`: full-width list row with the control visible, tinted when checked (pickers in a sheet).
   */
  appearance?: 'tile' | 'chip' | 'plain' | 'row'
  /** `md` 48px (default) · `sm` 48px on touch, 36px with a mouse (compact rows: tile and chip). */
  size?: 'md' | 'sm'
}

/** One checkbox or radio with its label. Group several in a <ChoiceGroup>. */
export function Choice({ type, label, description, appearance = 'tile', size = 'md', className, ...props }: ChoiceProps) {
  return (
    <label className={cx(styles.choice, styles[`choice--${appearance}`], size === 'sm' && styles['choice--sm'], className)}>
      <input type={type} className={styles.choice__input} {...props} />
      <span className={styles.choice__text}>
        <span>{label}</span>
        {description && appearance === 'tile' ? <span className={styles.choice__description}>{description}</span> : null}
      </span>
    </label>
  )
}

type ChoiceGroupProps = {
  legend: ReactNode
  children: ReactNode
  hint?: ReactNode
  error?: FieldErrors
  /** Adds «(opcional)» to the legend. */
  optional?: boolean
  /** `row` wraps options side by side (default) · `column` stacks them. */
  layout?: 'row' | 'column'
  /** Keep the legend for screen readers only (when a visible heading already names the group). */
  legendHidden?: boolean
  className?: string
}

/**
 * Fieldset + legend around a set of Choice controls. The error is linked with
 * aria-describedby (aria-invalid isn't supported on a group, so it isn't set here).
 */
export function ChoiceGroup({
  legend,
  children,
  hint,
  error,
  optional = false,
  layout = 'row',
  legendHidden = false,
  className,
}: ChoiceGroupProps) {
  const id = useId()
  const invalid = errorList(error).length > 0
  return (
    <fieldset className={cx(styles['choice-group'], className)} aria-describedby={joinIds(hint && `${id}-hint`, invalid && `${id}-error`)}>
      <legend className={cx(styles['choice-group__legend'], legendHidden && styles['choice-group__legend--hidden'])}>
        {legend}
        {optional ? <>{' '}<span className={styles['choice-group__optional']}>{formCopy.optional}</span></> : null}
      </legend>
      {hint ? (
        <p id={`${id}-hint`} className={styles['choice-group__hint']}>
          {hint}
        </p>
      ) : null}
      <div className={cx(styles['choice-group__options'], styles[`choice-group__options--${layout}`])}>{children}</div>
      <FieldError id={`${id}-error`} errors={error} />
    </fieldset>
  )
}
