"use client";

import { useId } from "react";
import { describedBy, fieldIds, hasErrors } from "./field-ids";
import { FieldError } from "./FieldError";
import styles from "./form.module.scss";
import type { FieldBaseProps } from "./TextField";

export type VitalSignFieldProps = FieldBaseProps & {
  /** Raw text as typed ("38,5", "38.", ""): parsed on the server, never blocked here. */
  value: string;
  onChange: (value: string) => void;
  /** Visible unit suffix, e.g. "kg", "°C", "lpm". */
  unit: string;
  /** The unit as read aloud, e.g. "kilogramos", "latidos por minuto". */
  unitName: string;
  /** Whole numbers only (heart / respiratory rate): numeric keypad instead of decimal. */
  integer?: boolean;
};

/**
 * Vital sign input for fast entry: a text input (not type="number", which
 * rejects the decimal comma in some locales and changes on scroll) with the
 * mobile numeric keypad, a fixed unit suffix that screen readers announce,
 * and the schema's messages as inline errors. Values are optional and never
 * blocked: out-of-range flags belong to a later stage.
 */
export function VitalSignField({ id, label, requirement, hint, errors, disabled, value, onChange, unit, unitName, integer = false }: VitalSignFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const ids = fieldIds(controlId);
  const invalid = hasErrors(errors);

  return (
    <div className={`${styles.field} ${styles.vital}`}>
      <div className={styles.labelRow}>
        <label htmlFor={controlId} className={styles.label}>
          {label}
        </label>
        {requirement && (
          <span id={ids.requirement} className={styles.requirement}>
            {requirement}
          </span>
        )}
      </div>
      <div className={styles.withUnit}>
        <input
          id={controlId}
          name={controlId}
          type="text"
          inputMode={integer ? "numeric" : "decimal"}
          autoComplete="off"
          spellCheck={false}
          className={styles.control}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy(requirement && ids.requirement, ids.unit, hint && ids.hint, invalid && ids.error)}
        />
        <span id={ids.unit} className={styles.unit}>
          <span aria-hidden="true">{unit}</span>
          <span className={styles.srOnly}>en {unitName}</span>
        </span>
      </div>
      {hint && (
        <p id={ids.hint} className={styles.hint}>
          {hint}
        </p>
      )}
      <FieldError id={ids.error} messages={errors} />
    </div>
  );
}
