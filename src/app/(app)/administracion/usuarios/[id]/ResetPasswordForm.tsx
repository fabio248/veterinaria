"use client";

import { useActionState } from "react";
import type { resetUserPassword } from "@/lib/users/actions";
import type { ResetPasswordFormState } from "@/lib/users/types";
import { FormField } from "../FormField";
import { FormStatus } from "../FormStatus";
import styles from "../users.module.scss";

type BoundResetPassword = (
  prev: ResetPasswordFormState,
  formData: FormData,
) => ReturnType<typeof resetUserPassword>;

export type ResetPasswordFormProps = {
  /** resetUserPassword bound to this user's id. */
  action: BoundResetPassword;
};

const initialState: ResetPasswordFormState = {};

export function ResetPasswordForm({ action }: ResetPasswordFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className={styles.form} noValidate>
      <FormField
        id="password"
        label="Nueva contraseña temporal"
        hint="Mínimo 8 caracteres. Cerrará todas las sesiones abiertas de esta persona."
        errors={state.fieldErrors?.password}
        inputProps={{ type: "password", autoComplete: "new-password", required: true }}
      />
      <FormStatus state={state} />
      <div className={styles.actions}>
        <button type="submit" className={styles.ghost} disabled={pending}>
          {pending ? "Restableciendo…" : "Restablecer contraseña"}
        </button>
      </div>
    </form>
  );
}
