import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./users.module.scss";

export type FormFieldProps = {
  id: string;
  label: string;
  errors?: string[];
  hint?: string;
  /** Custom control (e.g. a select). Defaults to an <input> with `inputProps`. */
  children?: ReactNode;
  inputProps?: InputHTMLAttributes<HTMLInputElement>;
};

/** Label + control + hint + inline errors, wired with aria attributes. */
export function FormField({ id, label, errors, hint, children, inputProps }: FormFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint && hintId, errors?.length && errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children ?? (
        <input
          id={id}
          name={id}
          aria-invalid={errors?.length ? true : undefined}
          aria-describedby={describedBy}
          {...inputProps}
        />
      )}
      {hint && (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      )}
      {errors?.length ? (
        <span id={errorId} className={styles.fieldError}>
          <span aria-hidden="true">⚠</span> {errors.join(" ")}
        </span>
      ) : null}
    </div>
  );
}
