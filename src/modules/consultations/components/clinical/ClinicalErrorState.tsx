"use client";

import styles from "./clinical.module.scss";

/** The error digest Next.js attaches to server errors, if any (never the message). */
export function errorReference(error: unknown): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest !== "" ? digest : null;
}

/**
 * Generic error panel with a retry button. Never renders `error.message`,
 * which for client errors could contain clinical values.
 */
export function ClinicalErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  const reference = errorReference(error);
  return (
    <main className={styles.page}>
      <section className={styles.message} role="alert">
        <h2 className={styles.messageTitle}>
          <span aria-hidden="true">✖</span>
          No se pudo mostrar esta pantalla
        </h2>
        <p>Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración.</p>
        {reference && <p>Referencia del error: {reference}</p>}
        <button type="button" className={styles.primaryLink} onClick={() => retry()}>
          Reintentar
        </button>
      </section>
    </main>
  );
}
