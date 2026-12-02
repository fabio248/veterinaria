"use client";

import { useRef, useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { FORM_CHANGE_KIND, type FormChange } from "../../definition/changes";
import styles from "./builder.module.scss";

const KIND_LABEL: Record<FormChange["kind"], string> = {
  [FORM_CHANGE_KIND.ADDED]: "Nueva",
  [FORM_CHANGE_KIND.RETIRED]: "Retirada",
  [FORM_CHANGE_KIND.CHANGED]: "Modificada",
  [FORM_CHANGE_KIND.SECTION_ADDED]: "Sección nueva",
  [FORM_CHANGE_KIND.SECTION_RETIRED]: "Sección retirada",
  [FORM_CHANGE_KIND.SECTION_CHANGED]: "Sección modificada",
  [FORM_CHANGE_KIND.REORDERED]: "Orden",
};

export type PublishDialogProps = {
  disabled: boolean;
  busy: boolean;
  changes: FormChange[];
  summary: string;
  nextNumber: number;
  /** Open consultation drafts (they move to the new version on their next save); null for patient data. */
  openDrafts: number | null;
  onConfirm: () => void;
};

/** «Publicar»: reviews what changes before the new version reaches every new record. */
export function PublishDialog({ disabled, busy, changes, summary, nextNumber, openDrafts, onConfirm }: PublishDialogProps) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={opener} type="button" variant="primary" disabled={disabled || busy} aria-busy={busy || undefined} onClick={() => setOpen(true)}>
        {busy ? "Publicando…" : "Publicar"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title={`Publicar la versión ${nextNumber}`}
        description={`${summary}.`}
        initialFocusRef={cancel}
        returnFocusRef={opener}
        actions={
          <>
            <Button ref={cancel} type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              Publicar versión {nextNumber}
            </Button>
          </>
        }
      >
        <ul className={styles.changeList}>
          {changes.map((change) => (
            <li key={`${change.kind}-${change.key}`}>
              <strong>{KIND_LABEL[change.kind]}:</strong> {change.subject}
              {change.details?.length ? ` (${change.details.join(", ")})` : ""}
            </li>
          ))}
        </ul>
        <p className={styles.meta}>
          Las consultas y pacientes nuevos usarán esta versión. Lo ya registrado se conserva con las preguntas de su momento.
          {openDrafts !== null && openDrafts > 0
            ? ` Hay ${openDrafts} ${openDrafts === 1 ? "borrador abierto" : "borradores abiertos"}: se actualizarán al guardarlos de nuevo.`
            : ""}
        </p>
      </Dialog>
    </>
  );
}
