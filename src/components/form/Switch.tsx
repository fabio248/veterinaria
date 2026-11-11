import styles from './switch.module.scss'

type SwitchProps = {
  label: string
  /** Shown under the label while the switch is on. */
  onDescription?: string
  checked: boolean
  onChange: (checked: boolean) => void
  /** Clinical alert styling (e.g. «Emergencia», triage rojo). */
  tone?: 'default' | 'alert'
}

export function Switch({ label, onDescription, checked, onChange, tone = 'default' }: SwitchProps) {
  return (
    <label className={`${styles.switch} ${tone === 'alert' && checked ? styles['switch--alert'] : ''}`}>
      <span className={styles['switch__text']}>
        <span className={styles['switch__label']}>{label}</span>
        {checked && onDescription ? <span className={styles['switch__description']}>{onDescription}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className={styles['switch__input']}
      />
      <span className={styles['switch__track']} aria-hidden="true">
        <span className={styles['switch__thumb']} />
      </span>
    </label>
  )
}
