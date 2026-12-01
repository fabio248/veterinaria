import styles from "./clinical.module.scss";

/** Loading fallback of the clinical screens (route loading.tsx): announced once, politely. */
export function LoadingState({ label }: { label: string }) {
  return (
    <main className={styles.page} aria-busy="true">
      <p role="status" className={styles.muted}>
        <span aria-hidden="true">⏳</span> {label}
      </p>
    </main>
  );
}
