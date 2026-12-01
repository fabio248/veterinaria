import type { ReactNode } from "react";
import styles from "./form.module.scss";

export type FormStatusTone = "info" | "success" | "warning" | "error";

export type FormStatusMessage = {
  tone: FormStatusTone;
  message: string;
  title?: string;
};

export type FormStatusProps = {
  status: FormStatusMessage | null;
  /** Extra content inside the message, e.g. "Cargar versión actual" buttons. */
  children?: ReactNode;
};

const ICONS: Record<FormStatusTone, string> = { info: "ℹ", success: "✓", warning: "⚠", error: "✖" };

/**
 * Form-level message (saving, saved, conflict, error), announced to screen
 * readers exactly once. The polite `role="status"` region is always rendered,
 * so non-error messages placed in it are announced; errors are inserted as a
 * sibling `role="alert"` (never inside the status region: nested live regions
 * are read twice by some screen readers). Icon + text, never color alone.
 */
export function FormStatus({ status, children }: FormStatusProps) {
  const isError = status?.tone === "error";
  const message = status && (
    <div className={styles.status} data-tone={status.tone}>
      <span aria-hidden="true">{ICONS[status.tone]}</span>
      <div className={styles.statusBody}>
        {status.title && <p className={styles.statusTitle}>{status.title}</p>}
        <p>{status.message}</p>
        {children}
      </div>
    </div>
  );
  return (
    <div>
      <div role="status" aria-atomic="true">
        {!isError && message}
      </div>
      {isError && <div role="alert">{message}</div>}
    </div>
  );
}
