"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { BackLink, Button, ButtonLink } from "@/components/ui";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { VisitReason } from "@/generated/prisma/enums";
import { ROUTES } from "@/lib/routes";
import type { ConsultationActionErrorCode } from "../../actions/action-result";
import type { createConsultationDraftAction } from "../../actions/consultation.actions";
import { consultationKeys, consultationMutations } from "../../query/consultation.query";
import { ConsultationForm } from "../consultation-form/ConsultationForm";
import { useConsultationForm } from "../consultation-form/useConsultationForm";
import { useUnsavedChangesWarning } from "../consultation-form/useUnsavedChangesWarning";
import { CloseConsultationDialog, missingClosingFields } from "../edit-consultation/CloseConsultationDialog";
import styles from "./new-consultation.module.scss";
import type { RenderedForm } from "../../ui/form-model";

/**
 * idle       -> can submit
 * submitting -> one request in flight; nothing else can start
 * created    -> confirmed by the server; never submitted again
 * uncertain  -> it may or may not have been created (no response, or UNEXPECTED: see below)
 * blocked    -> the server rejected the creation and trying again from here can't succeed: no
 *               permission, patient missing/inactive, or a code a create can't produce
 *
 * Only INVALID_INPUT (a confirmed rejection of the values) goes back to idle.
 */
type Phase = "idle" | "submitting" | "created" | "uncertain" | "blocked";

/** Expected rejections of a create; their domain messages already fit this screen. */
const BLOCKING_CODES: ReadonlySet<ConsultationActionErrorCode> = new Set(["FORBIDDEN", "PATIENT_NOT_FOUND", "PATIENT_INACTIVE"]);

/**
 * Shown for a rejection a create can't produce (NOT_FOUND, DEACTIVATED, CLOSED,
 * STALE_VERSION): their domain messages talk about editing an existing
 * consultation, which isn't an option here. It is a confirmed rejection, so it
 * never claims the draft was created.
 */
export const INCOMPATIBLE_STATUS = {
  tone: "error",
  title: "No se pudo crear el borrador",
  message:
    "El servidor rechazó la creación con una respuesta inesperada para una consulta nueva. Tus datos siguen en el formulario. Revisa el historial del paciente antes de intentarlo de nuevo desde una pantalla nueva.",
} as const;

export const UNCERTAIN_STATUS = {
  tone: "warning",
  title: "No se pudo confirmar el resultado",
  message:
    "Hubo un problema y no sabemos si la consulta se creó. Revisa el historial del paciente antes de volver a intentarlo, para no duplicarla. Tus datos siguen en el formulario.",
} as const;

/** Questions asked before one of this screen's links discards local data. */
export const LEAVE_PROMPTS = {
  unsaved: "Tienes cambios sin guardar. ¿Salir y descartarlos?",
  submitting: "Se está guardando el borrador. Si sales ahora, no podrás saber desde aquí si se creó. ¿Salir de todos modos?",
  uncertain: "Los datos de este formulario no se han confirmado y se descartarán al salir. Cópialos si los necesitas. ¿Continuar?",
} as const;

export type NewConsultationFormProps = {
  /** From the server-side patient header, not from the URL. The action re-validates it. */
  patientId: string;
  /** The motivos of the attendance in progress, prefilled (editable). */
  initialReasons?: readonly VisitReason[];
  /** Heading and patient card, rendered by the server between the back link and the form. */
  intro?: ReactNode;
  /** Dynamic expediente: the current «Consulta» form. */
  form?: RenderedForm | null;
};

/** What the user asked the one write of this screen to do. */
type Intent = "draft" | "close";

/**
 * New consultation: the shared form plus "Guardar borrador" and "Cerrar
 * consulta". Writes only on a button (or Enter, which saves the draft),
 * through createConsultationDraftAction, or createClosedConsultationAction
 * after the same irreversible-close confirmation as the edit screen (a visit
 * finished in one go never has to be saved as a draft first). Both use the
 * tested payload model (no identity, status or server dates). Protects
 * against double submission with a synchronous in-flight guard (state
 * updates are asynchronous, so a fast double click could otherwise slip
 * through before the button disables).
 *
 * Every in-app link of the page (this screen's back, Cancelar and status
 * links, and the app shell's header) asks before discarding local data, and
 * reload / close are covered by beforeunload (useUnsavedChangesWarning). The
 * browser's Back button is not intercepted.
 */
export function NewConsultationForm({ patientId, initialReasons, intro, form: renderedForm = null }: NewConsultationFormProps) {
  const router = useRouter();
  const form = useConsultationForm({ mode: "create", patientId, initialReasons, form: renderedForm });
  const [phase, setPhase] = useState<Phase>("idle");
  const [intent, setIntent] = useState<Intent>("draft");
  const [confirmingClose, setConfirmingClose] = useState(false);
  const inFlight = useRef(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const invalidateOnSuccess = {
    onSuccess: (result: Awaited<ReturnType<typeof createConsultationDraftAction>>) => {
      if (result.ok) void queryClient.invalidateQueries({ queryKey: consultationKeys.all });
    },
  };
  const createDraft = useMutation({ ...consultationMutations.createDraft(), ...invalidateOnSuccess });
  const createClosed = useMutation({ ...consultationMutations.createClosed(), ...invalidateOnSuccess });

  // While a create is pending, leaving would hide whether it happened: warn even with an empty form.
  // In-app links of the whole page (header included) ask with the same question as this screen's links.
  useUnsavedChangesWarning((form.dirty || phase === "submitting") && phase !== "created", leavePrompt());

  function markUncertain() {
    // The guard stays closed: never retried automatically, nor from this form instance.
    setPhase("uncertain");
    form.showStatus(UNCERTAIN_STATUS);
  }

  function requestClose() {
    if (inFlight.current || phase !== "idle") return;
    setConfirmingClose(true);
  }

  // Cancelling the dialog returns focus to «Cerrar consulta». flushSync unmounts the modal first:
  // while it is open, the page behind it is inert and can't take focus.
  function cancelClose() {
    flushSync(() => setConfirmingClose(false));
    const trigger = closeButtonRef.current;
    if (trigger && trigger.isConnected && !trigger.disabled) trigger.focus();
  }

  function confirmClose() {
    setConfirmingClose(false);
    void submit("close");
  }

  async function submit(nextIntent: Intent = "draft") {
    if (inFlight.current || phase !== "idle") return;
    const prepared = form.prepare(nextIntent === "close" ? "createClosed" : "create");
    if (!prepared) return;

    inFlight.current = true;
    setIntent(nextIntent);
    setPhase("submitting");
    form.markSaving();

    let result: Awaited<ReturnType<typeof createConsultationDraftAction>>;
    try {
      result = await (nextIntent === "close" ? createClosed : createDraft).mutateAsync(prepared.input);
    } catch {
      markUncertain(); // no response: the draft may exist
      return;
    }

    form.applyResult(prepared, result);
    if (result.ok) {
      // Confirmed (also when viewRefreshed is false). The guard stays closed for good.
      setPhase("created");
      try {
        router.push(ROUTES.clinical.detail(result.data.id));
      } catch {
        // Navigation failed: the draft exists; the success message offers the link.
      }
      return;
    }
    if (result.code === "UNEXPECTED") {
      // A create isn't idempotent, and UNEXPECTED can come from a COMMIT that failed in
      // transit after PostgreSQL applied it. Treat it as uncertain, never as "try again".
      markUncertain();
      return;
    }
    if (result.code === "INVALID_INPUT") {
      inFlight.current = false; // the user may fix the fields and save again
      setPhase("idle");
      return;
    }
    // Every other confirmed rejection: the guard stays closed and the values stay in the form.
    setPhase("blocked");
    if (!BLOCKING_CODES.has(result.code)) form.showStatus(INCOMPATIBLE_STATUS);
  }

  /** The question to ask before leaving through any in-app link of the page, or null to leave freely. */
  function leavePrompt(): string | null {
    if (phase === "created") return null;
    if (phase === "submitting") return LEAVE_PROMPTS.submitting;
    if (!form.dirty) return null;
    return phase === "uncertain" ? LEAVE_PROMPTS.uncertain : LEAVE_PROMPTS.unsaved;
  }

  const history = ROUTES.clinical.history(patientId);
  const statusActions =
    phase === "created" && form.consultationId ? (
      <Link href={ROUTES.clinical.detail(form.consultationId)} className={styles.statusLink}>
        Ver la consulta creada
      </Link>
    ) : phase === "uncertain" || phase === "blocked" ? (
      <Link href={history} className={styles.statusLink}>
        Ir al historial del paciente
      </Link>
    ) : null;

  return (
    <>
      <BackLink href={history}>Historial clínico</BackLink>
      {intro}
      <ConsultationForm
        form={form}
        idPrefix="nueva-consulta"
        busy={phase === "submitting" || phase === "created"}
        onSubmit={() => submit("draft")}
        statusActions={statusActions}
        actions={
          <>
            <Button type="submit" disabled={phase !== "idle"} aria-busy={(phase === "submitting" && intent === "draft") || undefined}>
              {phase === "submitting" && intent === "draft" ? "Guardando…" : phase === "created" && intent === "draft" ? "Borrador creado" : "Guardar borrador"}
            </Button>
            <Button
              ref={closeButtonRef}
              variant="ghost"
              onClick={requestClose}
              disabled={phase !== "idle"}
              aria-busy={(phase === "submitting" && intent === "close") || undefined}
            >
              {phase === "submitting" && intent === "close" ? "Cerrando…" : phase === "created" && intent === "close" ? "Consulta cerrada" : "Cerrar consulta"}
            </Button>
            <ButtonLink href={history} variant="ghost">
              {phase === "created" ? "Volver al historial" : "Cancelar"}
            </ButtonLink>
          </>
        }
      />
      {confirmingClose && (
        <CloseConsultationDialog
          creating
          missing={missingClosingFields(form.values, form.renderedForm)}
          hasPendingChanges={form.dirty}
          onConfirm={confirmClose}
          onCancel={cancelClose}
        />
      )}
    </>
  );
}
