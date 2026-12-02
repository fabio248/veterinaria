import type { CSSProperties } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import styles from './stepper.module.scss'

type StepperProps = {
  /** Step names in order («Mascota», «Propietario», «Hoy»). */
  steps: readonly string[]
  /** Zero-based index of the step on screen. Earlier steps show as completed. */
  current: number
  /** Accessible name of the list of steps. */
  label?: string
  /**
   * Announce «Paso 2 de 3: Propietario» politely when `current` changes (default). Turn it off
   * only when the page announces the step change itself.
   */
  announce?: boolean
  className?: string
}

/**
 * Step indicator for a form split into steps: «Paso 1 de 3» plus every step's name. The current
 * step has `aria-current="step"`; completed steps carry a check icon and a «completado» text, so
 * the state never depends on color. It only shows progress: the form owns the step state, the
 * buttons and the focus.
 */
export function Stepper({ steps, current, label = uiCopy.stepper.label, announce = true, className }: StepperProps) {
  const total = steps.length
  return (
    <div className={cx(styles.stepper, className)}>
      <p className={styles.stepper__count} aria-live={announce ? 'polite' : undefined} aria-atomic={announce || undefined}>
        {uiCopy.stepper.count(current + 1, total)}
        <span className={styles.stepper__sr}>: {steps[current]}</span>
      </p>
      <ol aria-label={label} className={styles.stepper__list} style={{ '--stepper-columns': total } as CSSProperties}>
        {steps.map((name, index) => {
          const state = index < current ? 'complete' : index === current ? 'current' : 'upcoming'
          return (
            <li
              key={name}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cx(styles.stepper__step, styles[`stepper__step--${state}`])}
            >
              <span className={styles.stepper__bar} aria-hidden="true" />
              <span className={styles.stepper__name}>
                {state === 'complete' ? <Icon name="check" className={styles.stepper__icon} /> : null}
                <span>
                  {index + 1} · {name}
                  {state === 'complete' ? <span className={styles.stepper__sr}> ({uiCopy.stepper.complete})</span> : null}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
