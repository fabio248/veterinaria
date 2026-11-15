"use client";

import { useId } from "react";
import { describedBy, fieldIds, hasErrors } from "./field-ids";
import { FieldError } from "./FieldError";
import styles from "./form.module.scss";

export type FieldBaseProps = {
  /** Control id (also its name). Generated when omitted. */
  id?: string;
  label: string;
  /** Short note next to the label, e.g. "Obligatorio para cerrar". Text, not just an asterisk. */
  requirement?: string;
  hint?: string;
  errors?: readonly string[];
  disabled?: boolean;
};

export type TextFieldProps = FieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  autoComplete?: string;
};

/**
 * Controlled single-line text field: label, optional requirement note, hint
 * and inline errors, all wired with htmlFor / aria-describedby /
 * aria-invalid. No native `required`: drafts may be incomplete, and the
 * server decides what a save or a close needs.
 */
export function TextField({ id, label, requirement, hint, errors, disabled, value, onChange, maxLength, autoComplete = "off" }: TextFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const ids = fieldIds(controlId);
  const invalid = hasErrors(errors);

  return (
    <div className={styles.field}>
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
      <input
        id={controlId}
        name={controlId}
        type="text"
        className={styles.control}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        autoComplete={autoComplete}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy(requirement && ids.requirement, hint && ids.hint, invalid && ids.error)}
      />
      {hint && (
        <p id={ids.hint} className={styles.hint}>
          {hint}
        </p>
      )}
      <FieldError id={ids.error} messages={errors} />
    </div>
  );
}
