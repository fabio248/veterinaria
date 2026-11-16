"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ROUTES } from "@/lib/routes";
import type { ConsultationActionErrorCode } from "../../actions/action-result";
import { closeConsultationAction, getConsultationForEditAction, updateConsultationDraftAction } from "../../actions/consultation.actions";
import { CLOSING_REQUIRED_FIELDS } from "../../constants";
import { CONSULTATION_ERROR_MESSAGES } from "../../errors";
import { closingFieldErrors } from "../../schema/consultation.schema";
import type { ConsultationDetail } from "../../types";
import { SOAP_FIELDS } from "../../ui/clinical-catalog";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationForm } from "../consultation-form/ConsultationForm";
import { useConsultationForm, type PreparedSave } from "../consultation-form/useConsultationForm";
import { useUnsavedChangesWarning } from "../consultation-form/useUnsavedChangesWarning";
import styles from "../new-consultation/new-consultation.module.scss";
import { CloseConsultationDialog, type MissingClosingField } from "./CloseConsultationDialog";

/**
 * idle            -> can save / close
 * submitting      -> a save in flight
 * closing         -> a close in flight
 * reloading       -> loading the current version after the user chose to discard local changes
 * checking        -> reading the current state after an uncertain close (no discard)
 * uncertain       -> a save got no response; a manual retry is safe (expectedVersion)
 * close-uncertain -> a close may or may not have applied; blocked until the state is checked
 * draft-unconfirmed -> a check still found the DRAFT at our version; the close may still be processing.
 *                   Writable like idle (expectedVersion protects a retry) and a new check is offered.
 * blocked         -> the draft can no longer be edited here (closed elsewhere, deactivated, missing, no permission)
 * closed          -> this close was confirmed; nothing can be written any more
 * A version conflict is form state (form.conflictVersion), not a phase.
 */
type Phase =
  | "idle"
  | "submitting"
  | "closing"
  | "reloading"
  | "checking"
  | "uncertain"
  | "close-uncertain"
  | "draft-unconfirmed"
  | "blocked"
  | "closed";

/** Phases where the form can save and close, as when idle. */
const WRITABLE_PHASES: ReadonlySet<Phase> = new Set(["idle", "draft-unconfirmed"]);

/** Failures after which writing from this form can't succeed. */
const BLOCKING_CODES: ReadonlySet<ConsultationActionErrorCode> = new Set(["FORBIDDEN", "NOT_FOUND", "DEACTIVATED", "CLOSED"]);

export const EDIT_UNCERTAIN_STATUS = {
  tone: "warning",
  title: "No se pudo confirmar el guardado",
  message:
    "Hubo un problema de comunicación y no sabemos si tus cambios se guardaron. Puedes volver a guardar: si el guardado anterior sí se aplicó, el sistema lo detectará como un conflicto y no sobrescribirá nada. Tus datos siguen en el formulario.",
} as const;

export const CLOSE_UNCERTAIN_STATUS = {
  tone: "warning",
  title: "No se pudo confirmar el cierre",
  message:
    "Hubo un problema y no sabemos si la consulta quedó cerrada. Comprueba su estado actual antes de continuar. Tus datos siguen en el formulario.",
} as const;

export const CLOSING_STATUS = { tone: "info", message: "Cerrando la consulta…" } as const;

export const CHECK_FOUND_CLOSED_STATUS = {
  tone: "warning",
  title: "La consulta aparece cerrada",
  message:
    "Ya no se puede modificar. Los datos que ves son los de este formulario y pueden diferir de los guardados; consulta el detalle para ver la versión guardada.",
} as const;

export const CHECK_STILL_DRAFT_STATUS = {
  tone: "warning",
  title: "La consulta todavía aparece en borrador",
  message:
    "Es posible que el cierre anterior siga procesándose. Comprueba de nuevo en unos segundos o vuelve a intentarlo: si ya se cerró, el sistema lo indicará y no se aplicará dos veces. Tus datos siguen en el formulario.",
} as const;

export const RELOAD_PROMPT = "Se descartarán los cambios de este formulario y se cargará la versión guardada actualmente. ¿Continuar?";
export const RELOAD_WARNING = "Cargar la versión actual descartará los cambios de este formulario. Si los necesitas, cópialos antes.";

export const EDIT_LEAVE_PROMPTS = {
  unsaved: "Tienes cambios sin guardar. ¿Salir y descartarlos?",
  busy: "Se está guardando o cargando la consulta. Si sales ahora, no podrás saber desde aquí cómo terminó. ¿Salir de todos modos?",
} as const;

const FIELD_LABELS: ReadonlyMap<string, string> = new Map(SOAP_FIELDS.map((field) => [field.key, field.label]));

export type EditConsultationFormProps = {
  detail: ConsultationDetail;
  /** Heading, patient card and consultation facts, rendered by the server between the back link and the form. */
  intro?: ReactNode;
};

/**
 * Edit a DRAFT and, when ready, close it.
 *
 * Saving sends only the changed fields with the version being edited
 * (expectedVersion). No autosave. Conflicts (STALE_VERSION) keep every local
 * value and block writing until the user explicitly loads the current
 * version, discarding local changes (with a confirmation). No merge.
 *
 * Closing uses the existing contract of closeConsultationAction: the same
 * request carries the pending changes and the close, and the service saves
 * them and closes in one transaction and one UPDATE (version + 1), validating
 * the required fields on the merged result. So nothing local is dropped and
 * nothing is saved without being closed. An explicit dialog states that the
 * close is irreversible. An uncertain close blocks every write until the user
 * checks the current state.
 */
export function EditConsultationForm({ detail, intro }: EditConsultationFormProps) {
  const router = useRouter();
  const form = useConsultationForm({ mode: "edit", detail });
  const [phase, setPhase] = useState<Phase>("idle");
  const [confirmingClose, setConfirmingClose] = useState(false);
  const inFlight = useRef(false);
  const lastClose = useRef<PreparedSave | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusAfterCancel = useRef(false);

  // After the dialog is cancelled (Cancelar or Escape) and unmounted, return focus to «Cerrar consulta»
  // if it still exists and is enabled. Not after confirming.
  useEffect(() => {
    if (confirmingClose || !restoreFocusAfterCancel.current) return;
    restoreFocusAfterCancel.current = false;
    const trigger = closeButtonRef.current;
    if (trigger && trigger.isConnected && !trigger.disabled) trigger.focus();
  }, [confirmingClose]);

  function cancelClose() {
    restoreFocusAfterCancel.current = true;
    setConfirmingClose(false);
  }
  const conflict = form.conflictVersion !== null;

  useUnsavedChangesWarning(form.dirty && phase !== "closed");

  async function submit() {
    if (inFlight.current || (!WRITABLE_PHASES.has(phase) && phase !== "uncertain")) return;
    const prepared = form.prepare("update"); // null without changes, in a conflict or when read-only
    if (!prepared) return;

    inFlight.current = true;
    setPhase("submitting");
    form.markSaving();

    let result: Awaited<ReturnType<typeof updateConsultationDraftAction>>;
    try {
      result = await updateConsultationDraftAction(prepared.input);
    } catch {
      inFlight.current = false; // manual retry only; never automatic
      setPhase("uncertain");
      form.showStatus(EDIT_UNCERTAIN_STATUS);
      return;
    }

    form.applyResult(prepared, result); // success: new baseline and version; failure: values untouched
    if (!result.ok && BLOCKING_CODES.has(result.code)) {
      setPhase("blocked"); // the guard stays closed: nothing more can be saved from this form
      return;
    }
    inFlight.current = false;
    setPhase("idle"); // success (also viewRefreshed: false), validation, conflict or a retryable error
  }

  /** Required fields still blank, checked with the schema's own closing rule (the server re-checks). */
  function missingClosingFields(): MissingClosingField[] {
    const current = Object.fromEntries(CLOSING_REQUIRED_FIELDS.map((field) => [field, form.values.text[field]])) as Record<
      (typeof CLOSING_REQUIRED_FIELDS)[number],
      string
    >;
    const errors = closingFieldErrors(current, {}) ?? {};
    return Object.entries(errors).map(([field, messages]) => ({
      field,
      label: FIELD_LABELS.get(field) ?? field,
      message: messages?.join(" ") ?? "",
    }));
  }

  function requestClose() {
    if (inFlight.current || !WRITABLE_PHASES.has(phase) || conflict || form.readOnly) return;
    setConfirmingClose(true);
  }

  async function confirmClose() {
    setConfirmingClose(false);
    if (inFlight.current || !WRITABLE_PHASES.has(phase)) return;
    const prepared = form.prepare("close"); // carries the pending changes; null in a conflict or when read-only
    if (!prepared) return;

    inFlight.current = true;
    lastClose.current = prepared;
    setPhase("closing");
    form.showStatus(CLOSING_STATUS);

    let result: Awaited<ReturnType<typeof closeConsultationAction>>;
    try {
      result = await closeConsultationAction(prepared.input);
    } catch {
      setPhase("close-uncertain"); // the guard stays closed until the state is checked
      form.showStatus(CLOSE_UNCERTAIN_STATUS);
      return;
    }

    form.applyResult(prepared, result);
    if (result.ok) {
      // Confirmed (also with viewRefreshed: false): the form is read-only for good; never written again.
      setPhase("closed");
      try {
        router.push(ROUTES.clinical.detail(result.data.id));
      } catch {
        // Navigation failed: the close stands; the status offers the link to the detail.
      }
      return;
    }
    if (result.code === "UNEXPECTED") {
      // May come from a COMMIT that failed in transit after PostgreSQL applied it.
      setPhase("close-uncertain");
      form.showStatus(CLOSE_UNCERTAIN_STATUS);
      return;
    }
    if (BLOCKING_CODES.has(result.code)) {
      setPhase("blocked");
      return;
    }
    inFlight.current = false; // validation (missing fields) or conflict: values kept, the user decides
    setPhase("idle");
  }

  /**
   * After an uncertain close: read the stored state without discarding anything.
   * CLOSED -> it is closed: lock the form but keep the local values visible (they may differ from the stored ones).
   * DRAFT at our version -> not closed yet, but the close may still be processing: no conclusion; the form is
   *   writable again (a retry carries expectedVersion) and another check is offered.
   * DRAFT at another version -> someone else changed it: a regular conflict (keep values, explicit reload).
   */
  async function checkCurrentState() {
    if ((phase !== "close-uncertain" && phase !== "draft-unconfirmed") || !form.consultationId) return;
    const previous = phase;
    setPhase("checking");
    let result: Awaited<ReturnType<typeof getConsultationForEditAction>>;
    try {
      result = await getConsultationForEditAction(form.consultationId);
    } catch {
      setPhase(previous);
      form.showStatus({ ...CLOSE_UNCERTAIN_STATUS, message: "Tampoco se pudo comprobar el estado actual. Tus datos siguen en el formulario; intenta de nuevo." });
      return;
    }
    if (!result.ok) {
      setPhase(BLOCKING_CODES.has(result.code) ? "blocked" : previous);
      form.showStatus({ tone: "error", message: result.message });
      return;
    }

    const current = result.data;
    if (current.status === "CLOSED") {
      // No loadDetail: the local values stay visible (locked); the detail shows the stored version.
      setPhase("blocked");
      form.showStatus(CHECK_FOUND_CLOSED_STATUS);
      return;
    }
    if (current.version === form.version) {
      inFlight.current = false;
      setPhase("draft-unconfirmed");
      form.showStatus(CHECK_STILL_DRAFT_STATUS);
      return;
    }
    // Someone else saved meanwhile: same handling as a STALE_VERSION answer (values kept, writing blocked).
    inFlight.current = false;
    setPhase("idle");
    if (lastClose.current) {
      form.applyResult(lastClose.current, {
        ok: false,
        code: "STALE_VERSION",
        message: CONSULTATION_ERROR_MESSAGES.STALE_VERSION,
        expectedVersion: form.version,
        currentVersion: current.version,
      });
    }
  }

  /** Explicit, confirmed replacement of the form with the stored version. */
  async function reloadCurrent() {
    if (phase === "submitting" || phase === "closing" || phase === "reloading" || phase === "checking" || !form.consultationId) return;
    if (form.dirty && !window.confirm(RELOAD_PROMPT)) return;

    const previous = phase;
    setPhase("reloading");
    let result: Awaited<ReturnType<typeof getConsultationForEditAction>>;
    try {
      result = await getConsultationForEditAction(form.consultationId);
    } catch {
      setPhase(previous);
      form.showStatus({ tone: "error", message: "No se pudo cargar la versión actual. Tus cambios siguen en el formulario; intenta de nuevo." });
      return;
    }
    if (!result.ok) {
      setPhase(BLOCKING_CODES.has(result.code) ? "blocked" : previous);
      form.showStatus({ tone: "error", message: result.message });
      return;
    }

    form.loadDetail(result.data);
    inFlight.current = false;
    setPhase("idle");
    if (result.data.status === "CLOSED") {
      form.showStatus({ tone: "info", message: "La consulta fue cerrada por otra persona y ahora es de solo lectura." });
    }
  }

  const inProgress = phase === "submitting" || phase === "closing" || phase === "reloading" || phase === "checking";

  function leavePrompt(): string | null {
    if (inProgress) return EDIT_LEAVE_PROMPTS.busy;
    if (phase === "closed") return null;
    return form.dirty ? EDIT_LEAVE_PROMPTS.unsaved : null;
  }

  /** Cancels the Link navigation unless the user confirms (Next's Link honors preventDefault). */
  function guardLeave(event: MouseEvent<HTMLAnchorElement>) {
    const prompt = leavePrompt();
    if (prompt && !window.confirm(prompt)) event.preventDefault();
  }

  const detailHref = ROUTES.clinical.detail(detail.id);
  const canReload = (conflict || phase === "uncertain") && !form.readOnly;
  const statusActions =
    phase === "close-uncertain" || phase === "checking" || phase === "draft-unconfirmed" ? (
      <button type="button" className={styles.ghost} onClick={checkCurrentState} disabled={phase === "checking"}>
        {phase === "checking" ? "Comprobando…" : phase === "draft-unconfirmed" ? "Comprobar de nuevo" : "Comprobar estado actual"}
      </button>
    ) : canReload ? (
      <>
        <p>{RELOAD_WARNING}</p>
        <button type="button" className={styles.ghost} onClick={reloadCurrent} disabled={phase === "reloading"}>
          {phase === "reloading" ? "Cargando…" : "Cargar versión actual"}
        </button>
      </>
    ) : phase === "blocked" || phase === "closed" || form.readOnly ? (
      <Link href={detailHref} className={styles.statusLink} onClick={guardLeave}>
        Ver la consulta
      </Link>
    ) : null;

  const writable = !conflict && !form.readOnly;
  const canSave = (WRITABLE_PHASES.has(phase) || phase === "uncertain") && writable && form.dirty;
  const canClose = WRITABLE_PHASES.has(phase) && writable;

  return (
    <>
      <Link href={detailHref} className={clinical.back} onClick={guardLeave}>
        ← Ver consulta
      </Link>
      {intro}
      <ConsultationForm
        form={form}
        idPrefix="editar-consulta"
        busy={inProgress}
        disabled={phase === "blocked" || phase === "close-uncertain"} /* nothing can be written: fields locked, local values kept visible */
        onSubmit={submit}
        statusActions={statusActions}
        actions={
          <>
            <button type="submit" className={styles.primary} disabled={!canSave} aria-busy={phase === "submitting" || undefined}>
              {phase === "submitting" ? "Guardando…" : "Guardar cambios"}
            </button>
            {!form.readOnly && phase !== "closed" && (
              <button
                ref={closeButtonRef}
                type="button"
                className={styles.ghost}
                onClick={requestClose}
                disabled={!canClose}
                aria-busy={phase === "closing" || undefined}
              >
                {phase === "closing" ? "Cerrando…" : "Cerrar consulta"}
              </button>
            )}
            <Link href={detailHref} className={styles.ghost} onClick={guardLeave}>
              {form.dirty && phase !== "closed" ? "Cancelar" : "Volver a la consulta"}
            </Link>
          </>
        }
      />
      {confirmingClose && (
        <CloseConsultationDialog
          missing={missingClosingFields()}
          hasPendingChanges={form.dirty}
          onConfirm={confirmClose}
          onCancel={cancelClose}
        />
      )}
    </>
  );
}
