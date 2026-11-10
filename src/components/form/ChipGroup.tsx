import { useId } from 'react'

import { formCopy } from '@/i18n/es/form'

import styles from './chip-group.module.scss'

type Option<T extends string> = { value: T; label: string }

type CommonProps<T extends string> = {
  legend: string
  name: string
  options: readonly Option<T>[]
  required?: boolean
  error?: string
}

type SingleProps<T extends string> = CommonProps<T> & {
  multiple?: false
  value: T | ''
  onChange: (value: T) => void
}

type MultipleProps<T extends string> = CommonProps<T> & {
  multiple: true
  value: readonly T[]
  onChange: (value: T[]) => void
}

/** Large tappable chips over native radio/checkbox inputs (keyboard and screen readers work as usual). */
export function ChipGroup<T extends string>(props: SingleProps<T> | MultipleProps<T>) {
  const { legend, name, options, required = false, error } = props
  const errorId = useId()

  const isChecked = (value: T) => (props.multiple ? props.value.includes(value) : props.value === value)

  const toggle = (value: T) => {
    if (props.multiple) {
      props.onChange(
        props.value.includes(value) ? props.value.filter((v) => v !== value) : [...props.value, value],
      )
    } else {
      props.onChange(value)
    }
  }

  return (
    <fieldset
      className={styles['chip-group']}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      <legend className={styles['chip-group__legend']}>
        {legend}
        {required ? null : <span className={styles['chip-group__optional']}> {formCopy.optional}</span>}
      </legend>
      <div className={styles['chip-group__options']}>
        {options.map((option) => (
          <label key={option.value} className={styles['chip-group__chip']}>
            <input
              type={props.multiple ? 'checkbox' : 'radio'}
              name={name}
              value={option.value}
              checked={isChecked(option.value)}
              onChange={() => toggle(option.value)}
              className={styles['chip-group__input']}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className={styles['chip-group__error']}>
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}
