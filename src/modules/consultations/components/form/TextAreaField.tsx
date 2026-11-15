"use client";

import { useId } from "react";
import { describedBy, fieldIds, hasErrors } from "./field-ids";
import { FieldError } from "./FieldError";
import styles from "./form.module.scss";
import type { FieldBaseProps } from "./TextField";

export type TextAreaFieldProps = FieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  maxLength?: number;
  /** Shows "N de MAX caracteres" under the field (needs maxLength). */
  showCount?: boolean;
};

const numberFormat = new Intl.NumberFormat("es-SV");

/** Controlled multi-line text field (SOAP sections), same wiring as TextField. */
export function TextAreaField({
  id,
  label,
  requirement,
  hint,
  errors,
  disabled,
  value,
  onChange,
  rows = 4,
  maxLength,
  showCount = false,
}: TextAreaFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const ids = fieldIds(controlId);
  const invalid = hasErrors(errors);
  const counted = showCount && maxLength !== undefined;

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
      <textarea
        id={controlId}
        name={controlId}
        className={styles.control}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy(requirement && ids.requirement, hint && ids.hint, invalid && ids.error, counted && ids.counter)}
      />
      {hint && (
        <p id={ids.hint} className={styles.hint}>
          {hint}
        </p>
      )}
      {counted && (
        <p id={ids.counter} className={styles.counter}>
          {numberFormat.format(Array.from(value).length)} de {numberFormat.format(maxLength)} caracteres
        </p>
      )}
      <FieldError id={ids.error} messages={errors} />
    </div>
  );
}
