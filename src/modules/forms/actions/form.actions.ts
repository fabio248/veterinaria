"use server";

/**
 * Server actions of the form builder (/administracion/formularios). Each one
 * checks FORMS_PERMISSION on the server first (requirePermission), then calls
 * the forms service, which checks it again and writes through runAudited.
 * Results carry safe Spanish messages only; never submitted values.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ForbiddenError, requirePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { describeUnexpectedError } from "@/modules/consultations/actions/action-result";
import { FORMS_PERMISSION } from "../constants";
import { FormError, FormStaleVersionError, FormTypeConflictError, FormValidationError, type FormErrorCode, type FormFieldErrors } from "../errors";
import { discardDraft, publishDraft, saveDraft, startDraft } from "../service/form.service";
import type { FormVersionView, PublishResult } from "../types";

const UNEXPECTED = "No se pudo completar la operación. Intenta de nuevo; si el problema continúa, avisa a la administración.";

export type FormActionFailure = {
  ok: false;
  code: FormErrorCode | "FORBIDDEN" | "UNEXPECTED";
  message: string;
  fieldErrors?: FormFieldErrors;
  currentVersion?: number;
  conflictKeys?: string[];
};
export type FormActionResult<Data> = { ok: true; data: Data } | FormActionFailure;

async function run<Data>(operation: string, fn: () => Promise<Data>): Promise<FormActionResult<Data>> {
  try {
    await requirePermission(FORMS_PERMISSION);
    const data = await fn();
    return { ok: true, data };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ForbiddenError) return { ok: false, code: "FORBIDDEN", message: "No tienes permiso para diseñar formularios." };
    if (error instanceof FormValidationError) return { ok: false, code: error.code, message: error.message, fieldErrors: error.fieldErrors };
    if (error instanceof FormStaleVersionError) return { ok: false, code: error.code, message: error.message, currentVersion: error.currentVersion };
    if (error instanceof FormTypeConflictError) return { ok: false, code: error.code, message: error.message, conflictKeys: error.keys };
    if (error instanceof FormError) return { ok: false, code: error.code, message: error.message };
    console.error("[forms] unexpected error", { operation, ...describeUnexpectedError(error) });
    return { ok: false, code: "UNEXPECTED", message: UNEXPECTED };
  }
}

async function actor() {
  return requirePermission(FORMS_PERMISSION);
}

/** Opens (or resumes) the draft of a form. */
export async function startDraftAction(scope: unknown): Promise<FormActionResult<FormVersionView>> {
  return run("start", async () => startDraft(await actor(), scope));
}

/** Autosave of the builder: the whole definition at the edited version. */
export async function saveDraftAction(input: unknown): Promise<FormActionResult<FormVersionView>> {
  return run("save", async () => saveDraft(await actor(), input));
}

/** Publishes the draft; it becomes the form used by new records. */
export async function publishDraftAction(input: unknown): Promise<FormActionResult<PublishResult>> {
  const result = await run("publish", async () => publishDraft(await actor(), input));
  if (result.ok) {
    try {
      revalidatePath(ROUTES.admin.forms);
    } catch (error) {
      console.error("[forms] revalidation failed", describeUnexpectedError(error));
    }
  }
  return result;
}

/** Discards the draft; the published form stays as it is. */
export async function discardDraftAction(input: unknown): Promise<FormActionResult<null>> {
  return run("discard", async () => {
    await discardDraft(await actor(), input);
    return null;
  });
}
