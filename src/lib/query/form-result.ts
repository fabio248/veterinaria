import { uiCopy } from "@/i18n/es/ui";

type FormResult = { error?: string };

/**
 * The state a form shows for a mutation whose action returns `{ error, fieldErrors, success }`:
 * the action's answer, a generic error when the request itself failed (no answer), or nothing yet.
 */
export function formResult<T extends FormResult>(mutation: { data?: T; isError: boolean }): T {
  if (mutation.data) return mutation.data;
  return (mutation.isError ? { error: uiCopy.requestFailed } : {}) as T;
}
