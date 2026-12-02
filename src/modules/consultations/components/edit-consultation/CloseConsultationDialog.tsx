"use client";

import { useRef } from "react";
import { Alert, Button } from "@/components/ui";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { closingFieldErrors } from "../../closing";
import { RULE_FIELD_LABELS } from "../../ui/clinical-catalog";
import { closingSnapshotFromValues, type ConsultationFormValues, type RenderedForm } from "../../ui/form-model";
import { isEmptyUi } from "@/modules/forms/definition/ui-values";
import dialogStyles from "./close-dialog.module.scss";

export type MissingClosingField = { field: string; label: string; message: string };

/**
 * Required fields still blank, with the server's own closing rule (it re-checks): those the
 * form's motivos require, then the configurable questions marked «Obligatorio para cerrar». A
 * field is required if either says so. `field` is the control's id suffix (`campo-<key>` for a
 * configurable question).
 */
export function missingClosingFields(values: ConsultationFormValues, form?: RenderedForm | null): MissingClosingField[] {
  const errors = closingFieldErrors(closingSnapshotFromValues(values), {}) ?? {};
  const core = Object.entries(errors).map(([field, messages]) => ({
    field,
    label: RULE_FIELD_LABELS[field] ?? field,
    message: messages?.join(" ") ?? "",
  }));
  const configurable = (form?.definition.sections ?? [])
    .flatMap((section) => section.fields)
    .filter((field) => field.required && isEmptyUi(values.custom?.[field.key]))
    .map((field) => ({ field: `campo-${field.key}`, label: field.label, message: "Obligatorio para cerrar." }));
  return [...core, ...configurable];
}

export type CloseConsultationDialogProps = {
  /** Required fields still blank in the form (from the schema's own closing rule). */
  missing: MissingClosingField[];
  /** The form has unsaved changes: they are saved by the same close. */
  hasPendingChanges: boolean;
  /** A new consultation: confirming creates it already closed (no draft is saved first). */
  creating?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Explicit confirmation of an irreversible close: a modal native <dialog>, rendered only while
 * confirming. Focus starts on "Cancelar", so Enter or a stray click can't close the consultation;
 * Escape cancels; Tab wraps inside it (useFocusTrap, which also opens and closes the <dialog>).
 * With missing required fields it explains what's missing and offers no confirmation (the server
 * validates anyway).
 */
export function CloseConsultationDialog({ missing, hasPendingChanges, creating = false, onConfirm, onCancel }: CloseConsultationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // The form returns focus to «Cerrar consulta» itself, only after cancelling.
  const focusTrap = useFocusTrap<HTMLDialogElement>({ initialFocusRef: cancelRef, restoreFocus: false, onEscape: onCancel });
  const canConfirm = missing.length === 0;

  return (
    <dialog
      {...focusTrap}
      className={dialogStyles.dialog}
      aria-labelledby="cerrar-consulta-titulo"
      aria-describedby="cerrar-consulta-descripcion"
      onCancel={(event) => {
        event.preventDefault(); // other close requests (Android back): let React state close it
        onCancel();
      }}
    >
      <h2 id="cerrar-consulta-titulo">¿Cerrar la consulta?</h2>
      <div id="cerrar-consulta-descripcion" className={dialogStyles.body}>
        <p>
          <strong>Cerrar es irreversible.</strong> La consulta quedará en solo lectura: no se podrá editar, reabrir ni volver a borrador.
        </p>
        {creating && canConfirm && <p>La consulta se guardará y se cerrará en un solo paso, sin pasar por borrador.</p>}
        {!creating && hasPendingChanges && canConfirm && <p>Los cambios sin guardar del formulario se guardarán en el mismo cierre.</p>}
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
        <Button ref={cancelRef} variant="ghost" onClick={onCancel}>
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
