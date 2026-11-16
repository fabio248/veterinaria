"use client";

import Link from "next/link";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ROUTES } from "@/lib/routes";
import type { ConsultationActionErrorCode } from "../../actions/action-result";
import { getConsultationForEditAction, updateConsultationDraftAction } from "../../actions/consultation.actions";
import type { ConsultationDetail } from "../../types";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationForm } from "../consultation-form/ConsultationForm";
import { useConsultationForm } from "../consultation-form/useConsultationForm";
import { useUnsavedChangesWarning } from "../consultation-form/useUnsavedChangesWarning";
import styles from "../new-consultation/new-consultation.module.scss";

/**
 * idle       -> can save (when there are changes and no conflict)
 * submitting -> one save in flight
 * reloading  -> loading the current version after the user chose to discard local changes
 * uncertain  -> the save got no response; a manual retry is safe (see below)
 * blocked    -> the draft can no longer be edited here (closed, deactivated, missing, no permission)
 * A version conflict is form state (form.conflictVersion), not a phase.
 */
type Phase = "idle" | "submitting" | "reloading" | "uncertain" | "blocked";

/** Update failures after which saving from this form can't succeed. */
const BLOCKING_CODES: ReadonlySet<ConsultationActionErrorCode> = new Set(["FORBIDDEN", "NOT_FOUND", "DEACTIVATED", "CLOSED"]);

export const EDIT_UNCERTAIN_STATUS = {
  tone: "warning",
  title: "No se pudo confirmar el guardado",
  message:
    "Hubo un problema de comunicación y no sabemos si tus cambios se guardaron. Puedes volver a guardar: si el guardado anterior sí se aplicó, el sistema lo detectará como un conflicto y no sobrescribirá nada. Tus datos siguen en el formulario.",
} as const;

export const RELOAD_PROMPT = "Se descartarán los cambios de este formulario y se cargará la versión guardada actualmente. ¿Continuar?";
export const RELOAD_WARNING = "Cargar la versión actual descartará los cambios de este formulario. Si los necesitas, cópialos antes.";

export const EDIT_LEAVE_PROMPTS = {
  unsaved: "Tienes cambios sin guardar. ¿Salir y descartarlos?",
  busy: "Se está guardando o cargando la consulta. Si sales ahora, no podrás saber desde aquí cómo terminó. ¿Salir de todos modos?",
} as const;

export type EditConsultationFormProps = {
  detail: ConsultationDetail;
  /** Heading, patient card and consultation facts, rendered by the server between the back link and the form. */
  intro?: ReactNode;
};

/**
 * Edit a DRAFT: the shared form, preloaded, plus "Guardar cambios". Each save
 * sends only the changed fields with the version being edited
 * (expectedVersion), through updateConsultationDraftAction. No autosave.
 *
 * Conflicts (STALE_VERSION) keep every local value and block saving until the
 * user explicitly loads the current version, which discards local changes
 * (with a confirmation). No automatic overwrite and no merge.
 *
 * Retrying after an uncertain save is safe: expectedVersion makes a repeated
 * write fail as a conflict instead of overwriting.
 */
export function EditConsultationForm({ detail, intro }: EditConsultationFormProps) {
  const form = useConsultationForm({ mode: "edit", detail });
  const [phase, setPhase] = useState<Phase>("idle");
  const inFlight = useRef(false);
  const conflict = form.conflictVersion !== null;

  useUnsavedChangesWarning(form.dirty);

  async function submit() {
    if (inFlight.current || (phase !== "idle" && phase !== "uncertain")) return;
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

  /** Explicit, confirmed replacement of the form with the stored version. */
  async function reloadCurrent() {
    if (phase === "submitting" || phase === "reloading" || !form.consultationId) return;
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

  function leavePrompt(): string | null {
    if (phase === "submitting" || phase === "reloading") return EDIT_LEAVE_PROMPTS.busy;
    return form.dirty ? EDIT_LEAVE_PROMPTS.unsaved : null;
  }

  /** Cancels the Link navigation unless the user confirms (Next's Link honors preventDefault). */
  function guardLeave(event: MouseEvent<HTMLAnchorElement>) {
    const prompt = leavePrompt();
    if (prompt && !window.confirm(prompt)) event.preventDefault();
  }

  const detailHref = ROUTES.clinical.detail(detail.id);
  const canReload = (conflict || phase === "uncertain") && !form.readOnly;
  const statusActions = canReload ? (
    <>
      <p>{RELOAD_WARNING}</p>
      <button type="button" className={styles.ghost} onClick={reloadCurrent} disabled={phase === "reloading"}>
        {phase === "reloading" ? "Cargando…" : "Cargar versión actual"}
      </button>
    </>
  ) : phase === "blocked" || form.readOnly ? (
    <Link href={detailHref} className={styles.statusLink} onClick={guardLeave}>
      Ver la consulta
    </Link>
  ) : null;

  const busy = phase === "submitting" || phase === "reloading";
  const canSave = (phase === "idle" || phase === "uncertain") && !conflict && !form.readOnly && form.dirty;

  return (
    <>
      <Link href={detailHref} className={clinical.back} onClick={guardLeave}>
        ← Ver consulta
      </Link>
      {intro}
      <ConsultationForm
        form={form}
        idPrefix="editar-consulta"
        busy={busy}
        disabled={phase === "blocked"} /* nothing can be saved: fields locked, local values kept visible */
        onSubmit={submit}
        statusActions={statusActions}
        actions={
          <>
            <button type="submit" className={styles.primary} disabled={!canSave} aria-busy={phase === "submitting" || undefined}>
              {phase === "submitting" ? "Guardando…" : "Guardar cambios"}
            </button>
            <Link href={detailHref} className={styles.ghost} onClick={guardLeave}>
              {form.dirty ? "Cancelar" : "Volver a la consulta"}
            </Link>
          </>
        }
      />
    </>
  );
}
