import type { UserFormState } from "@/lib/users/types";
import styles from "./users.module.scss";

export type FormStatusProps = { state: UserFormState };

/** Form-level error or success message, announced to screen readers. */
export function FormStatus({ state }: FormStatusProps) {
  if (state.error) {
    return (
      <p role="alert" className={styles.error}>
        <span aria-hidden="true">⚠</span> {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p role="status" className={styles.success}>
        <span aria-hidden="true">✓</span> {state.success}
      </p>
    );
  }
  return null;
}
