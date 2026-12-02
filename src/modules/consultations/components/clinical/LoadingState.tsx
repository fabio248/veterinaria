import { LoadingState as SharedLoadingState } from "@/components/ui";
import styles from "./clinical.module.scss";

/** Loading fallback of the clinical screens (route loading.tsx): announced once, politely. */
export function LoadingState({ label }: { label: string }) {
  return (
    <main className={styles.page} aria-busy="true">
      <SharedLoadingState label={label} rows={3} />
    </main>
  );
}
