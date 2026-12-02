"use client";

import { useActionState } from "react";
import { authFormClassName } from "@/components/auth/AuthScreen";
import { Alert, Button, Field, PasswordInput } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import type { setPasswordWithLink } from "@/lib/auth/password-actions";
import type { SetPasswordFormState } from "@/lib/users/types";

type BoundSetPassword = (prev: SetPasswordFormState, formData: FormData) => ReturnType<typeof setPasswordWithLink>;

export type SetPasswordFormProps = {
  /** For password managers: saves the new password under this account. */
  email: string;
  /** setPasswordWithLink bound to the link's token. */
  action: BoundSetPassword;
};

const initialState: SetPasswordFormState = {};
const copy = authCopy.setPassword;

export function SetPasswordForm({ email, action }: SetPasswordFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const errors = state.fieldErrors ?? {};
  // Field errors are shown on their fields; the generic summary is redundant then.
  const formError = errors.password || errors.confirmPassword ? undefined : state.error;

  return (
    <form action={formAction} className={authFormClassName} noValidate>
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Field id="password" label={copy.password} hint={copy.passwordHint} error={errors.password} required>
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field id="confirmPassword" label={copy.confirmPassword} error={errors.confirmPassword} required>
        <PasswordInput name="confirmPassword" autoComplete="new-password" />
      </Field>

      {formError && (
        <Alert tone="error" role="alert">
          {formError}
        </Alert>
      )}

      <Button type="submit" size="lg" fullWidth loading={pending}>
        {pending ? copy.submitting : copy.submit}
      </Button>
    </form>
  );
}
