/**
 * Form-level messages for each action result. Pure; the texts come from the
 * result itself (safe domain messages) or are fixed UI strings.
 */
import type { ConsultationActionResult, ConsultationWriteReceipt } from "../actions/action-result";
import type { FormStatusMessage } from "../components/form/FormStatus";
import { CLINIC_TIME_ZONE } from "@/lib/time/clinic-date";

const timeFormat = new Intl.DateTimeFormat("es-SV", { timeStyle: "short", timeZone: CLINIC_TIME_ZONE });

/** createClosed: a new consultation created already closed. */
export type SaveKind = "create" | "createClosed" | "update" | "close";

const SUCCESS_TEXT: Record<SaveKind, string> = {
  create: "Borrador creado",
  createClosed: "Consulta cerrada",
  update: "Borrador guardado",
  close: "Consulta cerrada",
};

export function statusFromResult(kind: SaveKind, result: ConsultationActionResult<ConsultationWriteReceipt>): FormStatusMessage {
  if (result.ok) {
    const at = timeFormat.format(new Date(result.data.savedAt));
    // es-SV times end in "a. m." / "p. m.": don't add a second period.
    const message = `${SUCCESS_TEXT[kind]} a las ${at}${at.endsWith(".") ? "" : "."}`;
    return result.viewRefreshed
      ? { tone: "success", message }
      : { tone: "info", message: `${message} Los cambios están guardados; actualiza la página si no los ves reflejados.` };
  }
  switch (result.code) {
    case "INVALID_INPUT":
      return {
        tone: "error",
        message: [result.message, ...result.formErrors].join(" "),
      };
    case "STALE_VERSION":
      return {
        tone: "warning",
        title: "Hay cambios más recientes",
        message: `${result.message} Tus cambios siguen en el formulario y no se han guardado.`,
      };
    default:
      return { tone: "error", message: result.message };
  }
}

/** Shown while an action is running. */
export const SAVING_STATUS: FormStatusMessage = { tone: "info", message: "Guardando…" };
