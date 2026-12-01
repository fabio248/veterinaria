import styles from "./form.module.scss";

export type FieldErrorProps = {
  /** Referenced by the control's aria-describedby. */
  id: string;
  messages?: readonly string[];
};

/**
 * Inline validation message of one field: icon + text (never color alone).
 * Not a live region: the form-level FormStatus announces that there are
 * errors, and each field's message is read when the field gets focus.
 */
export function FieldError({ id, messages }: FieldErrorProps) {
  if (!messages || messages.length === 0) return null;
  return (
    <p id={id} className={styles.fieldError}>
      <span aria-hidden="true">⚠</span>
      <span>{messages.join(" ")}</span>
    </p>
  );
}
