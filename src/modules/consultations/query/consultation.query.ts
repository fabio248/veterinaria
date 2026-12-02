import { mutationOptions, queryOptions } from "@tanstack/react-query";

import {
  closeConsultationAction,
  createClosedConsultationAction,
  createConsultationDraftAction,
  getConsultationForEditAction,
  updateConsultationDraftAction,
} from "../actions/consultation.actions";

/**
 * Query keys and options of the consultation module. Consultation pages are server-rendered; the
 * client only writes (server actions) and, after an uncertain close or a version conflict, re-reads
 * the stored draft on demand. Writes invalidate `consultationKeys.all`.
 *
 * The server actions return a result object (`{ ok: false, code, … }`) instead of throwing for
 * domain failures: the forms branch on it. A thrown error means no response (the write may have
 * applied), which `mutateAsync` / `fetchQuery` reject with, exactly like awaiting the action did.
 */
export const consultationKeys = {
  all: ["consultations"] as const,
  forEdits: () => [...consultationKeys.all, "for-edit"] as const,
  forEdit: (id: string) => [...consultationKeys.forEdits(), id] as const,
};

export const consultationQueries = {
  /**
   * The stored draft, for «Comprobar estado» and «Cargar la versión actual». Always read from the
   * server (staleTime 0): the point is to see what is stored *now*. Never retried automatically.
   */
  forEdit: (id: string) =>
    queryOptions({
      queryKey: consultationKeys.forEdit(id),
      queryFn: () => getConsultationForEditAction(id),
      staleTime: 0,
      retry: false,
    }),
};

/**
 * Never pass a server action itself as `mutationFn`: React Query calls it as `mutationFn(variables,
 * context)`, and a server action would send that context (it holds the QueryClient) to the server as
 * a second argument. Each one is wrapped so the action receives the input only.
 */
export const consultationMutations = {
  createDraft: () =>
    mutationOptions({
      mutationKey: [...consultationKeys.all, "create"],
      mutationFn: (input: unknown) => createConsultationDraftAction(input),
    }),
  /** A new consultation created already closed (irreversible). */
  createClosed: () =>
    mutationOptions({
      mutationKey: [...consultationKeys.all, "create-closed"],
      mutationFn: (input: unknown) => createClosedConsultationAction(input),
    }),
  updateDraft: () =>
    mutationOptions({
      mutationKey: [...consultationKeys.all, "update"],
      mutationFn: (input: unknown) => updateConsultationDraftAction(input),
    }),
  close: () =>
    mutationOptions({
      mutationKey: [...consultationKeys.all, "close"],
      mutationFn: (input: unknown) => closeConsultationAction(input),
    }),
};
