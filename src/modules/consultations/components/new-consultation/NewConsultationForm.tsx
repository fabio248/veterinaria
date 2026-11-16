"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ROUTES } from "@/lib/routes";
import type { ConsultationActionErrorCode } from "../../actions/action-result";
import { createConsultationDraftAction } from "../../actions/consultation.actions";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationForm } from "../consultation-form/ConsultationForm";
import { useConsultationForm } from "../consultation-form/useConsultationForm";
import { useUnsavedChangesWarning } from "../consultation-form/useUnsavedChangesWarning";
import styles from "./new-consultation.module.scss";

/**
 * idle       -> can submit
 * submitting -> one request in flight; nothing else can start
 * created    -> confirmed by the server; never submitted again
 * uncertain  -> it may or may not have been created (no response, or UNEXPECTED: see below)
 * blocked    -> the server said creating is impossible here (no permission, patient missing/inactive)
 */
type Phase = "idle" | "submitting" | "created" | "uncertain" | "blocked";

/** Failures after which trying again from this screen can't succeed. */
const BLOCKING_CODES: ReadonlySet<ConsultationActionErrorCode> = new Set(["FORBIDDEN", "PATIENT_NOT_FOUND", "PATIENT_INACTIVE"]);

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
  /** Heading and patient card, rendered by the server between the back link and the form. */
  intro?: ReactNode;
};

/**
 * New consultation: the shared form plus "Guardar borrador". Writes only on
 * the button (or Enter), through createConsultationDraftAction, with the
 * tested payload model (no identity, status or server dates). Protects
 * against double submission with a synchronous in-flight guard (state
 * updates are asynchronous, so a fast double click could otherwise slip
 * through before the button disables).
 *
 * This screen's own links (back, Cancelar, history in the status) ask before
 * discarding local data. The browser's Back button and the global menu are
 * not intercepted; reload / close are covered by beforeunload.
 */
export function NewConsultationForm({ patientId, intro }: NewConsultationFormProps) {
  const router = useRouter();
  const form = useConsultationForm({ mode: "create", patientId });
  const [phase, setPhase] = useState<Phase>("idle");
  const inFlight = useRef(false);

  useUnsavedChangesWarning(form.dirty && phase !== "created");

  function markUncertain() {
    // The guard stays closed: never retried automatically, nor from this form instance.
    setPhase("uncertain");
    form.showStatus(UNCERTAIN_STATUS);
  }

  async function submit() {
    if (inFlight.current || phase !== "idle") return;
    const prepared = form.prepare("create");
    if (!prepared) return;

    inFlight.current = true;
    setPhase("submitting");
    form.markSaving();

    let result: Awaited<ReturnType<typeof createConsultationDraftAction>>;
    try {
      result = await createConsultationDraftAction(prepared.input);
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
    if (BLOCKING_CODES.has(result.code)) {
      setPhase("blocked");
      return;
    }
    inFlight.current = false; // validation: the user may fix the fields and save again
    setPhase("idle");
  }

  /** The question to ask before leaving through one of this screen's links, or null to leave freely. */
  function leavePrompt(): string | null {
    if (phase === "created") return null;
    if (phase === "submitting") return LEAVE_PROMPTS.submitting;
    if (!form.dirty) return null;
    return phase === "uncertain" ? LEAVE_PROMPTS.uncertain : LEAVE_PROMPTS.unsaved;
  }

  /** Cancels the Link navigation unless the user confirms (Next's Link honors preventDefault). */
  function guardLeave(event: MouseEvent<HTMLAnchorElement>) {
    const prompt = leavePrompt();
    if (prompt && !window.confirm(prompt)) event.preventDefault();
  }

  const history = ROUTES.clinical.history(patientId);
  const statusActions =
    phase === "created" && form.consultationId ? (
      <Link href={ROUTES.clinical.detail(form.consultationId)} className={styles.statusLink}>
        Ver la consulta creada
      </Link>
    ) : phase === "uncertain" || phase === "blocked" ? (
      <Link href={history} className={styles.statusLink} onClick={guardLeave}>
        Ir al historial del paciente
      </Link>
    ) : null;

  return (
    <>
      <Link href={history} className={clinical.back} onClick={guardLeave}>
        ← Historial clínico
      </Link>
      {intro}
      <ConsultationForm
        form={form}
        idPrefix="nueva-consulta"
        busy={phase === "submitting" || phase === "created"}
        onSubmit={submit}
        statusActions={statusActions}
        actions={
          <>
            <button type="submit" className={styles.primary} disabled={phase !== "idle"} aria-busy={phase === "submitting" || undefined}>
              {phase === "submitting" ? "Guardando…" : phase === "created" ? "Borrador creado" : "Guardar borrador"}
            </button>
            <Link href={history} className={styles.ghost} onClick={guardLeave}>
              {phase === "created" ? "Volver al historial" : "Cancelar"}
            </Link>
          </>
        }
      />
    </>
  );
}
