"use client";

import { useMutation } from "@tanstack/react-query";
import { Button, Field, LiveAlert, PasswordInput } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { formResult } from "@/lib/query/form-result";
import { userMutations } from "@/lib/users/query/users.query";
import styles from "./change-password.module.scss";

const copy = authCopy.accountPassword;

export function ChangePasswordForm({ email }: { email: string }) {
  const change = useMutation(userMutations.changeOwnPassword());
  const state = formResult(change);
  const errors = state.fieldErrors ?? {};
  const alert = state.error
    ? ({ tone: "error", message: state.error } as const)
    : state.success
      ? ({ tone: "success", message: state.success } as const)
      : null;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (change.isPending) return;
    const form = event.currentTarget;
    // The fields clear only after a successful change; on an error they keep what was typed.
    change.mutate(new FormData(form), { onSuccess: (result) => result.success && form.reset() });
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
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
        <Button type="submit" loading={change.isPending}>
          {change.isPending ? copy.submitting : copy.submit}
        </Button>
      </div>
    </form>
  );
}
