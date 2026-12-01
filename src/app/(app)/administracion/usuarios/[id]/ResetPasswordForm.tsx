"use client";

import { useActionState } from "react";
import { Button, Field, PasswordInput } from "@/components/ui";
import type { resetUserPassword } from "@/lib/users/actions";
import type { ResetPasswordFormState } from "@/lib/users/types";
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
      <Field
        id="password"
        label="Nueva contraseña temporal"
        hint="Mínimo 8 caracteres. Cerrará todas las sesiones abiertas de esta persona."
        error={state.fieldErrors?.password}
        required
      >
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={pending}>
          {pending ? "Restableciendo…" : "Restablecer contraseña"}
        </Button>
      </div>
    </form>
  );
}
