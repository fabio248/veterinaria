import { mutationOptions } from "@tanstack/react-query";

import { changeOwnPassword } from "@/lib/auth/password-actions";
import { createUser, sendUserPasswordLink, setUserActive, updateUser } from "@/lib/users/actions";

/**
 * Mutations of user management and the account's own password. The user pages are
 * server-rendered and nothing in the client cache holds users, so there is nothing to invalidate:
 * each action calls `revalidatePath`, which refreshes the server-rendered page in the same response
 * (and `createUser` redirects to the new user's page).
 *
 * The actions keep their `useActionState` shape `(prev, formData)`; `prev` is unused, so the
 * wrappers pass `{}`. Never pass an action as `mutationFn` directly: React Query calls
 * `mutationFn(variables, context)` and the context would be sent to the server.
 *
 * Validation and rule failures come back as `{ error, fieldErrors }`; only a thrown error (no
 * response) rejects the mutation.
 */
export const userKeys = {
  all: ["users"] as const,
  user: (id: string) => [...userKeys.all, id] as const,
};

export const userMutations = {
  create: () =>
    mutationOptions({
      mutationKey: [...userKeys.all, "create"],
      mutationFn: (formData: FormData) => createUser({}, formData),
    }),
  update: (id: string) =>
    mutationOptions({
      mutationKey: [...userKeys.user(id), "update"],
      mutationFn: (formData: FormData) => updateUser(id, {}, formData),
    }),
  setActive: (id: string) =>
    mutationOptions({
      mutationKey: [...userKeys.user(id), "set-active"],
      mutationFn: (active: boolean) => setUserActive(id, active),
    }),
  sendPasswordLink: (id: string) =>
    mutationOptions({
      mutationKey: [...userKeys.user(id), "password-link"],
      mutationFn: () => sendUserPasswordLink(id),
    }),
  changeOwnPassword: () =>
    mutationOptions({
      mutationKey: ["account", "password"],
      mutationFn: (formData: FormData) => changeOwnPassword({}, formData),
    }),
};
