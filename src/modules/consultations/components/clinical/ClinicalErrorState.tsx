"use client";

import { Button, EmptyState } from "@/components/ui";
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
      <EmptyState
        role="alert"
        tone="error"
        title="No se pudo mostrar esta pantalla"
        description={
          <>
            <p>Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración.</p>
            {reference && <p>Referencia del error: {reference}</p>}
          </>
        }
        action={<Button onClick={() => retry()}>Reintentar</Button>}
      />
    </main>
  );
}
