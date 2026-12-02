"use client";

import { Alert, Button } from "@/components/ui";
import dialogStyles from "./close-dialog.module.scss";

export type MissingClosingField = { field: string; label: string; message: string };

/**
 * Ref callback: opens the dialog as a modal when it mounts and closes it when it unmounts
 * (`open` as a fallback where showModal doesn't exist, e.g. jsdom). Focus goes to the safe choice.
 */
function showModalOnMount(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
  dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
  return () => {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
  };
}

export type CloseConsultationDialogProps = {
  /** Required fields still blank in the form (from the schema's own closing rule). */
  missing: MissingClosingField[];
  /** The form has unsaved changes: they are saved by the same close. */
  hasPendingChanges: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Explicit confirmation of an irreversible close. A modal native <dialog>
 * (showModal when available; `open` as a fallback, e.g. in jsdom). Focus
 * starts on "Cancelar", so Enter or a stray click can't close the
 * consultation; Escape cancels. With missing required fields it explains
 * what's missing and offers no confirmation (the server validates anyway).
 */
export function CloseConsultationDialog({ missing, hasPendingChanges, onConfirm, onCancel }: CloseConsultationDialogProps) {
  const canConfirm = missing.length === 0;

  return (
    <dialog
      ref={showModalOnMount}
      className={dialogStyles.dialog}
      aria-labelledby="cerrar-consulta-titulo"
      aria-describedby="cerrar-consulta-descripcion"
      onCancel={(event) => {
        event.preventDefault(); // Escape: let React state close it
        onCancel();
      }}
    >
      <h2 id="cerrar-consulta-titulo">¿Cerrar la consulta?</h2>
      <div id="cerrar-consulta-descripcion" className={dialogStyles.body}>
        <p>
          <strong>Cerrar es irreversible.</strong> La consulta quedará en solo lectura: no se podrá editar, reabrir ni volver a borrador.
        </p>
        {hasPendingChanges && canConfirm && <p>Los cambios sin guardar del formulario se guardarán en el mismo cierre.</p>}
        {!canConfirm && (
          <Alert role="alert" tone="warning" title="Para cerrar, completa:">
            <ul className={dialogStyles.missing}>
              {missing.map((item) => (
                <li key={item.field}>
                  <strong>{item.label}:</strong> {item.message}
                </li>
              ))}
            </ul>
          </Alert>
        )}
      </div>
      <div className={dialogStyles.actions}>
        <Button data-initial-focus variant="ghost" onClick={onCancel}>
          {canConfirm ? "Cancelar" : "Volver al formulario"}
        </Button>
        {canConfirm && (
          <Button onClick={onConfirm}>
            Sí, cerrar consulta
          </Button>
        )}
      </div>
    </dialog>
  );
}
