"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { RenderedForm } from "../../ui/form-model";
import Link from "next/link";
import { BackLink, Button, ButtonLink } from "@/components/ui";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ROUTES } from "@/lib/routes";
import type { ConsultationActionErrorCode } from "../../actions/action-result";
import type { closeConsultationAction, getConsultationForEditAction, updateConsultationDraftAction } from "../../actions/consultation.actions";
import { errorMessage, missingFieldLabels } from "@/i18n/es/errors";
import { ApiRequestError, api } from "@/lib/http/api-client";
import { API_ROUTES } from "@/lib/routes";
import { queueKeys } from "@/modules/queue/query/queue.query";
import { QUEUE_ACTION } from "@/modules/queue/constants";
import { consultationKeys, consultationMutations, consultationQueries } from "../../query/consultation.query";
import { CONSULTATION_ERROR_MESSAGES } from "../../error-codes";
import type { ConsultationDetail } from "../../types";
import { ConsultationForm } from "../consultation-form/ConsultationForm";
import { useConsultationForm, type PreparedSave } from "../consultation-form/useConsultationForm";
import { useUnsavedChangesWarning } from "../consultation-form/useUnsavedChangesWarning";
import styles from "../new-consultation/new-consultation.module.scss";
import { CloseConsultationDialog, missingClosingFields } from "./CloseConsultationDialog";
import { useDraftAutosave } from "./useDraftAutosave";

/**
 * idle            -> can save / close
 * submitting      -> a save in flight
 * closing         -> a close in flight
 * reloading       -> loading the current version after the user chose to discard local changes
 * checking        -> reading the current state after an uncertain close (no discard)
 * uncertain       -> a save got no response or UNEXPECTED (it may have applied); a manual retry is safe (expectedVersion)
 * close-uncertain -> a close may or may not have applied; blocked until the state is checked
 * draft-unconfirmed -> a check still found the DRAFT at our version; the close may still be processing.
 *                   Writable like idle (expectedVersion protects a retry) and a new check is offered.
 * blocked         -> the draft can no longer be edited here (closed elsewhere, deactivated, missing, no permission)
 * finishing       -> «Marcar como atendido» / «Devolver a la cola» in flight (after saving)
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
  | "finishing"
  | "closed";

/** Phases where the form can save and close, as when idle. */
const WRITABLE_PHASES: ReadonlySet<Phase> = new Set(["idle", "draft-unconfirmed"]);

/** Failures after which writing from this form can't succeed. */
const BLOCKING_CODES: ReadonlySet<ConsultationActionErrorCode> = new Set(["FORBIDDEN", "NOT_FOUND", "DEACTIVATED", "CLOSED"]);

export const EDIT_UNCERTAIN_STATUS = {
  tone: "warning",
  title: "No se pudo confirmar el guardado",
  message:
    "Hubo un problema y no sabemos si tus cambios se guardaron. Puedes volver a guardar: si el guardado anterior sí se aplicó, el sistema lo detectará como un conflicto y no sobrescribirá nada. Tus datos siguen en el formulario.",
} as const;

/**
 * A version conflict after a save whose result was uncertain: the newer
 * version may be this user's own earlier save, so it is never attributed to
 * someone else (the domain's STALE_VERSION text says "otra persona").
 */
export const UNCERTAIN_CONFLICT_STATUS = {
  tone: "warning",
  title: "Hay cambios más recientes",
  message:
    "La consulta ya no está en la versión que editabas. Puede que tu guardado anterior sí se haya aplicado o que se haya guardado desde otra sesión. Tus cambios siguen en el formulario y no se sobrescribió nada. Carga la versión actual para comprobarlo; esto descartará los cambios de este formulario, así que cópialos si los necesitas.",
} as const;

/**
 * After an uncertain close, the check found the draft at another version: the
 * close didn't apply to this version (a close is irreversible, so it would be
 * CLOSED), but who saved the newer version is unknown.
 */
export const CHECK_CONFLICT_STATUS = {
  tone: "warning",
  title: "Hay cambios más recientes",
  message:
    "La consulta sigue en borrador, pero con una versión guardada más reciente que la de este formulario, así que el cierre no se aplicó sobre tu versión. Tus cambios siguen en el formulario y no se sobrescribió nada. Carga la versión actual para continuar; esto descartará los cambios de este formulario, así que cópialos si los necesitas.",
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

/**
 * A save found the consultation already closed: someone closed it from another screen («Marcar como
 * atendido» in the queue or the expediente, another tab) with what was stored then. What this form
 * typed after its last save is not in the record, so the user is told to copy it.
 */
export const CLOSED_ELSEWHERE_STATUS = {
  tone: "error",
  title: "La consulta se cerró desde otra pantalla",
  message:
    "Por ejemplo, con «Marcar como atendido» en la cola. Se cerró con lo que estaba guardado: lo que escribiste aquí después no quedó en la consulta. Sigue en el formulario para que lo copies.",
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
  /** close-uncertain / draft-unconfirmed: the outcome of an irreversible close isn't known yet (not "unsaved changes"). */
  uncertainClose:
    "No se ha podido confirmar si la consulta quedó cerrada. Si sales ahora, no podrás comprobarlo desde aquí y se descartarán los datos del formulario que no se hayan guardado. ¿Salir de todos modos?",
  /** blocked (e.g. found CLOSED): nothing can be saved any more, so it isn't "unsaved changes" to keep editing. */
  blocked:
    "Esta consulta ya no se puede modificar desde aquí. Si sales, se perderán los datos de este formulario que no se guardaron; cópialos si los necesitas. ¿Salir de todos modos?",
} as const;

export type EditConsultationFormProps = {
  detail: ConsultationDetail;
  /** Heading, patient card and consultation facts, rendered by the server between the back link and the form. */
  intro?: ReactNode;
  /** Dynamic expediente: the «Consulta» form version the draft was started with (it keeps it). */
  form?: RenderedForm | null;
  /** Read-only values of retired configurable fields, rendered after the fields. */
  afterFields?: ReactNode;
  /**
   * The queue visit the draft belongs to, while it is in consultation: the form
   * then offers «Marcar como atendido» (save, close the consultation and finish
   * the visit, atomically on the server) and «Devolver a la cola» (save, then
   * put the visit back; the draft stays and continues when it restarts).
   */
  visit?: { entryId: string } | null;
};

const ID_PREFIX = "editar-consulta";

/** A blank field that closing needs, with the element to focus. */
type MissingField = { label: string; elementId: string };

export const FINISHING_STATUS = { tone: "info", message: "Cerrando la consulta y marcando como atendido…" } as const;

function focusField(elementId: string) {
  const element = document.getElementById(elementId);
  const target = element?.matches("input, textarea, select") ? element : element?.querySelector<HTMLElement>("input, textarea, select");
  target?.focus();
}

/**
 * Edit a DRAFT and, when ready, close it.
 *
 * Saving sends only the changed fields with the version being edited
 * (expectedVersion). Autosave: a moment after the last change, when a field
 * loses focus, when the tab is hidden, and before leaving through an in-app
 * link (the link waits for the save; a failed save keeps the user here with
 * the status). Saves never lock the fields. «Guardar cambios» saves at once.
 * Autosave stops in any state that needs a decision (conflict, uncertain
 * save, blocked). Conflicts (STALE_VERSION) keep every local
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
export function EditConsultationForm({ detail, intro, form: renderedForm = null, afterFields, visit = null }: EditConsultationFormProps) {
  const router = useRouter();
  const form = useConsultationForm({ mode: "edit", detail, form: renderedForm });
  const [phase, setPhase] = useState<Phase>("idle");
  const [confirmingClose, setConfirmingClose] = useState(false);
  const inFlight = useRef(false);
  const queryClient = useQueryClient();
  const invalidateConsultations = () => queryClient.invalidateQueries({ queryKey: consultationKeys.all });
  const updateDraft = useMutation({
    ...consultationMutations.updateDraft(),
    onSuccess: (result) => {
      if (result.ok) void invalidateConsultations();
    },
  });
  const closeDraft = useMutation({
    ...consultationMutations.close(),
    onSuccess: (result) => {
      if (!result.ok) return;
      void invalidateConsultations();
      // Closing finishes the visit's consultation: the queue's «En atención» list changes.
      void queryClient.invalidateQueries({ queryKey: queueKeys.all });
    },
  });
  /** The stored draft, read now (never from cache): for the state check and the explicit reload. */
  const fetchStored = (id: string) => queryClient.fetchQuery(consultationQueries.forEdit(id));
  const lastClose = useRef<PreparedSave | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  /** A save's result was uncertain and no later save, close or reload settled it: conflicts stay neutral. */
  const saveUncertain = useRef(false);

  // Cancelling the dialog (Cancelar or Escape) returns focus to «Cerrar consulta», if it still exists
  // and is enabled. Not after confirming. flushSync unmounts the dialog first: while it is open as a
  // modal, the page behind it is inert and can't take focus.
  function cancelClose() {
    flushSync(() => setConfirmingClose(false));
    const trigger = closeButtonRef.current;
    if (trigger && trigger.isConnected && !trigger.disabled) trigger.focus();
  }
  const conflict = form.conflictVersion !== null;

  const inProgress = phase === "submitting" || phase === "closing" || phase === "reloading" || phase === "checking" || phase === "finishing";
  /** Saves (manual or automatic) never lock the fields: typing continues while one is in flight. */
  const locksFields = inProgress && phase !== "submitting";
  /** Unsaved changes here are saved before leaving instead of asking (see the link guard below). */
  const autosaves = phase === "idle" && !conflict && !form.readOnly && !confirmingClose;

  // In-app links while there is something to save wait for it (see useDraftAutosave).
  const savesBeforeLeaving = (autosaves && form.dirty) || phase === "submitting";
  const autosave = useDraftAutosave({
    handlers: { save: submit, confirmClose },
    active: autosaves,
    dirty: form.dirty,
    values: form.values,
    savesBeforeLeaving,
    navigate: router.push,
  });
  const flush = autosave.flush;

  /** A close whose outcome isn't confirmed either way: no response / UNEXPECTED, or a check still found the DRAFT. */
  const closeUnconfirmed = phase === "close-uncertain" || phase === "draft-unconfirmed";

  // Warn on reload / close of the tab with unsaved changes, while an operation is pending or while a
  // close is unconfirmed, even with a clean form; never after a confirmed close. The listener follows the
  // phase through an effect, i.e. from the render after the phase changes, not synchronously with the click.
  // In-app links of the whole page (header included) ask with the same question as this screen's links.
  useUnsavedChangesWarning((form.dirty || inProgress || closeUnconfirmed) && phase !== "closed", leavePrompt());

  function markSaveUncertain() {
    saveUncertain.current = true;
    inFlight.current = false; // manual retry only (expectedVersion protects it); never automatic
    setPhase("uncertain");
    form.showStatus(EDIT_UNCERTAIN_STATUS);
  }

  /** Saves the pending changes. true when nothing is left unsaved (also when there was nothing to save). */
  function submit(): Promise<boolean> {
    if (inFlight.current || (!WRITABLE_PHASES.has(phase) && phase !== "uncertain")) return Promise.resolve(false);
    const prepared = form.prepare("update"); // null without changes, in a conflict or when read-only
    if (!prepared) return Promise.resolve(!form.dirty && !conflict);
    return autosave.track(save(prepared));
  }

  async function save(prepared: PreparedSave): Promise<boolean> {
    inFlight.current = true;
    setPhase("submitting");
    form.markSaving();

    let result: Awaited<ReturnType<typeof updateConsultationDraftAction>>;
    try {
      result = await updateDraft.mutateAsync(prepared.input);
    } catch {
      markSaveUncertain(); // no response: the save may have applied
      return false;
    }

    form.applyResult(prepared, result); // success: new baseline and version; failure: values and version untouched
    if (result.ok) {
      saveUncertain.current = false; // the stored version is known again
    } else if (result.code === "UNEXPECTED") {
      // May come from a COMMIT that failed in transit after PostgreSQL applied it: uncertain, not "failed".
      markSaveUncertain();
      return false;
    } else if (BLOCKING_CODES.has(result.code)) {
      setPhase("blocked"); // the guard stays closed: nothing more can be saved from this form
      // Closed elsewhere (e.g. «Marcar como atendido» from the queue) with this typing unsaved: say so.
      if (result.code === "CLOSED") form.showStatus(CLOSED_ELSEWHERE_STATUS);
      return false;
    } else if (result.code === "STALE_VERSION" && saveUncertain.current) {
      form.showStatus(UNCERTAIN_CONFLICT_STATUS);
    }
    inFlight.current = false;
    setPhase("idle"); // success (also viewRefreshed: false), validation or conflict
    return result.ok;
  }

  function requestClose() {
    if (inFlight.current || !WRITABLE_PHASES.has(phase) || conflict || form.readOnly) return;
    setConfirmingClose(true);
  }

  async function confirmClose() {
    setConfirmingClose(false);
    // An autosave started just before: close from the state it leaves (its version and baseline).
    if (await autosave.afterPendingSave()) return autosave.latest.current.confirmClose();
    if (inFlight.current || !WRITABLE_PHASES.has(phase)) return;
    const prepared = form.prepare("close"); // carries the pending changes; null in a conflict or when read-only
    if (!prepared) return;

    inFlight.current = true;
    lastClose.current = prepared;
    setPhase("closing");
    form.showStatus(CLOSING_STATUS);

    let result: Awaited<ReturnType<typeof closeConsultationAction>>;
    try {
      result = await closeDraft.mutateAsync(prepared.input);
    } catch {
      setPhase("close-uncertain"); // the guard stays closed until the state is checked
      form.showStatus(CLOSE_UNCERTAIN_STATUS);
      return;
    }

    form.applyResult(prepared, result);
    if (result.ok) {
      // Confirmed (also with viewRefreshed: false): the form is read-only for good; never written again.
      saveUncertain.current = false;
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
    if (result.code === "STALE_VERSION" && saveUncertain.current) form.showStatus(UNCERTAIN_CONFLICT_STATUS);
    inFlight.current = false; // validation (missing fields) or conflict: values kept, the user decides
    setPhase("idle");
  }

  /**
   * After an uncertain close: read the stored state without discarding anything.
   * CLOSED -> it is closed: lock the form but keep the local values visible (they may differ from the stored ones).
   * DRAFT at our version -> not closed yet, but the close may still be processing: no conclusion; the form is
   *   writable again (a retry carries expectedVersion) and another check is offered.
   * DRAFT at another version -> another write happened (author unknown): a regular conflict (keep values,
   *   explicit reload) with a neutral message.
   */
  async function checkCurrentState() {
    if ((phase !== "close-uncertain" && phase !== "draft-unconfirmed") || !form.consultationId) return;
    const previous = phase;
    setPhase("checking");
    let result: Awaited<ReturnType<typeof getConsultationForEditAction>>;
    try {
      result = await fetchStored(form.consultationId);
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
    // Another write happened meanwhile: same handling as a STALE_VERSION answer (values kept, writing
    // blocked), but who wrote it is unknown, so the message doesn't attribute it to someone else.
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
      form.showStatus(CHECK_CONFLICT_STATUS);
    }
  }

  /** Blank fields that closing needs: those the motivos require, then the form's «Obligatorio para cerrar» ones. */
  function missingForFinish(): MissingField[] {
    return missingClosingFields(form.values, form.renderedForm).map(({ field, label }) => ({ label, elementId: `${ID_PREFIX}-${field}` }));
  }

  function showMissing(missing: MissingField[]) {
    form.showStatus({
      tone: "error",
      title: "Faltan datos para cerrar la consulta",
      message: `Completa: ${missing.map((field) => field.label).join(", ")}. La visita sigue en consulta.`,
    });
    if (missing[0]) focusField(missing[0].elementId);
  }

  /**
   * «Marcar como atendido»: required fields first (listed, first one focused), then the pending
   * changes are saved, then the queue finishes the visit, closing the consultation in the same
   * transaction (the server re-checks the required fields on what is stored).
   */
  async function finishVisit() {
    if (!visit || inFlight.current || !WRITABLE_PHASES.has(phase) || conflict || form.readOnly) return;
    const missing = missingForFinish();
    if (missing.length > 0) {
      showMissing(missing);
      return;
    }
    if (!(await flush())) return; // the save's own status explains what went wrong
    await queueAction(QUEUE_ACTION.FINISH);
  }

  /** «Devolver a la cola»: saves, then puts the visit back. The draft stays and continues when it restarts. */
  async function releaseVisit() {
    if (!visit || inFlight.current || !WRITABLE_PHASES.has(phase) || conflict || form.readOnly) return;
    if (!(await flush())) return;
    await queueAction(QUEUE_ACTION.RELEASE);
  }

  async function queueAction(action: typeof QUEUE_ACTION.FINISH | typeof QUEUE_ACTION.RELEASE) {
    if (!visit) return;
    inFlight.current = true;
    setPhase("finishing");
    form.showStatus(action === QUEUE_ACTION.FINISH ? FINISHING_STATUS : { tone: "info", message: "Devolviendo a la cola…" });
    try {
      await api.post(API_ROUTES.queueEntryAction(visit.entryId, action), {});
    } catch (error) {
      // Both actions are idempotent by target state: trying again is safe.
      inFlight.current = false;
      setPhase("idle");
      const labels = missingFieldLabels(error);
      form.showStatus({ tone: "error", message: errorMessage(error) });
      if (labels.length > 0 && error instanceof ApiRequestError) {
        const first = (error.details?.missing as { key: string; configurable: boolean }[] | undefined)?.[0];
        if (first) focusField(first.configurable ? `${ID_PREFIX}-campo-${first.key}` : `${ID_PREFIX}-${first.key}`);
      }
      return;
    }
    setPhase("closed");
    router.push(ROUTES.queue);
  }

  /** Explicit, confirmed replacement of the form with the stored version. */
  async function reloadCurrent() {
    if (phase === "submitting" || phase === "closing" || phase === "reloading" || phase === "checking" || !form.consultationId) return;
    if (form.dirty && !window.confirm(RELOAD_PROMPT)) return;

    const previous = phase;
    setPhase("reloading");
    let result: Awaited<ReturnType<typeof getConsultationForEditAction>>;
    try {
      result = await fetchStored(form.consultationId);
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
    saveUncertain.current = false; // the form now holds the stored version
    inFlight.current = false;
    setPhase("idle");
    if (result.data.status === "CLOSED") {
      form.showStatus({ tone: "info", message: "La consulta fue cerrada por otra persona y ahora es de solo lectura." });
    }
  }

  /** The question to ask before leaving through any in-app link of the page, or null to leave freely. */
  function leavePrompt(): string | null {
    if (savesBeforeLeaving) return null; // saved first by the link guard above
    if (inProgress) return EDIT_LEAVE_PROMPTS.busy;
    if (phase === "closed") return null;
    // Same conditions as the beforeunload warning: an unconfirmed close asks even with a clean form.
    if (closeUnconfirmed) return EDIT_LEAVE_PROMPTS.uncertainClose;
    if (!form.dirty) return null;
    return phase === "blocked" ? EDIT_LEAVE_PROMPTS.blocked : EDIT_LEAVE_PROMPTS.unsaved;
  }

  const detailHref = ROUTES.clinical.detail(detail.id);
  const canReload = (conflict || phase === "uncertain") && !form.readOnly;
  const needsStateCheck = phase === "close-uncertain" || phase === "checking" || phase === "draft-unconfirmed";
  const offersReload = !needsStateCheck && canReload;
  const statusActions =
    needsStateCheck ? (
      <Button variant="ghost" onClick={checkCurrentState} disabled={phase === "checking"}>
        {phase === "checking" ? "Comprobando…" : phase === "draft-unconfirmed" ? "Comprobar de nuevo" : "Comprobar estado actual"}
      </Button>
    ) : offersReload ? (
      <Button variant="ghost" onClick={reloadCurrent} disabled={phase === "reloading"}>
        {phase === "reloading" ? "Cargando…" : "Cargar versión actual"}
      </Button>
    ) : phase === "blocked" || phase === "closed" || form.readOnly ? (
      <Link href={detailHref} className={styles.statusLink}>
        Ver la consulta
      </Link>
    ) : null;

  const writable = !conflict && !form.readOnly;
  const canSave = (WRITABLE_PHASES.has(phase) || phase === "uncertain") && writable && form.dirty;
  const canClose = WRITABLE_PHASES.has(phase) && writable;

  return (
    <>
      <BackLink href={detailHref}>Ver consulta</BackLink>
      {intro}
      <div
        className={styles.autosaveScope}
        onBlur={(event) => {
          // Only when focus leaves the form: its own buttons (close, finish) carry or flush the changes themselves.
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          if (autosaves && form.dirty) void autosave.latest.current.save();
        }}
      >
      <ConsultationForm
        afterFields={afterFields}
        form={form}
        idPrefix={ID_PREFIX}
        busy={locksFields}
        disabled={phase === "blocked" || phase === "close-uncertain"} /* nothing can be written: fields locked, local values kept visible */
        onSubmit={submit}
        statusActions={statusActions}
        statusDetails={offersReload ? <p>{RELOAD_WARNING}</p> : undefined}
        actions={
          <>
            <Button type="submit" disabled={!canSave} aria-busy={phase === "submitting" || undefined}>
              {phase === "submitting" ? "Guardando…" : "Guardar cambios"}
            </Button>
            {visit && !form.readOnly && phase !== "closed" && (
              <>
                <Button size="lg" onClick={finishVisit} disabled={!canClose} aria-busy={phase === "finishing" || undefined}>
                  {phase === "finishing" ? "Guardando…" : "Marcar como atendido"}
                </Button>
                <Button variant="secondary" onClick={releaseVisit} disabled={!canClose}>
                  Devolver a la cola
                </Button>
              </>
            )}
            {!visit && !form.readOnly && phase !== "closed" && (
              <Button
                ref={closeButtonRef}
                variant="ghost"
                onClick={requestClose}
                disabled={!canClose}
                aria-busy={phase === "closing" || undefined}
              >
                {phase === "closing" ? "Cerrando…" : "Cerrar consulta"}
              </Button>
            )}
            <ButtonLink href={detailHref} variant="ghost">
              {form.dirty && phase !== "closed" && phase !== "blocked" ? "Cancelar" : "Volver a la consulta"}
            </ButtonLink>
          </>
        }
      />
      </div>
      {confirmingClose && (
        <CloseConsultationDialog
          missing={missingClosingFields(form.values, form.renderedForm)}
          hasPendingChanges={form.dirty}
          onConfirm={confirmClose}
          onCancel={cancelClose}
        />
      )}
    </>
  );
}
