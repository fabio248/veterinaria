"use client";

import { useActionState } from "react";
import { Button, Field, LiveAlert, PasswordInput } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { changeOwnPassword } from "@/lib/auth/password-actions";
import type { ChangePasswordFormState } from "@/lib/users/types";
import styles from "./change-password.module.scss";

const initialState: ChangePasswordFormState = {};
const copy = authCopy.accountPassword;

export function ChangePasswordForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(changeOwnPassword, initialState);
  const errors = state.fieldErrors ?? {};
  const alert = state.error
    ? ({ tone: "error", message: state.error } as const)
    : state.success
      ? ({ tone: "success", message: state.success } as const)
      : null;

  return (
    // Keyed on the result so the fields clear after a successful change.
    <form key={state.success} action={formAction} className={styles.form} noValidate>
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Field id="currentPassword" label={copy.currentPassword} error={errors.currentPassword} required>
        <PasswordInput name="currentPassword" autoComplete="current-password" />
      </Field>
      <Field id="password" label={copy.password} hint={copy.passwordHint} error={errors.password} required>
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field id="confirmPassword" label={copy.confirmPassword} error={errors.confirmPassword} required>
        <PasswordInput name="confirmPassword" autoComplete="new-password" />
      </Field>
      <LiveAlert alert={alert} />
      <div className={styles.actions}>
        <Button type="submit" loading={pending}>
          {pending ? copy.submitting : copy.submit}
        </Button>
      </div>
    </form>
  );
}
