import Link from "next/link";
import styles from "./clinical.module.scss";

export type PageMessageProps = {
  title: string;
  message: string;
  /** "alert" for errors the user should notice; plain region otherwise (empty states). */
  urgent?: boolean;
  icon?: string;
  action?: { href: string; label: string };
};

/** Full-width state panel: empty, not found, forbidden, unexpected error. Icon + text. */
export function PageMessage({ title, message, urgent = false, icon = "ℹ", action }: PageMessageProps) {
  return (
    <section className={styles.message} role={urgent ? "alert" : undefined} aria-label={urgent ? undefined : title}>
      <h2 className={styles.messageTitle}>
        <span aria-hidden="true">{icon}</span>
        {title}
      </h2>
      <p>{message}</p>
      {action && <Link href={action.href}>{action.label}</Link>}
    </section>
  );
}
