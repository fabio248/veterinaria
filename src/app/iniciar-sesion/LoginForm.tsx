"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, PasswordInput } from "@/components/ui";
import { authFormClassName } from "@/components/auth/AuthScreen";
import { authCopy } from "@/i18n/es/auth";
import { clearUserTabState } from "@/lib/navigation/tab-state";
import { login } from "./actions";
import type { LoginFormState } from "./types";

const initialState: LoginFormState = {};
const ERROR_ID = "login-error";
const copy = authCopy.login;

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);
  // One message for both fields: the server doesn't say which one was wrong.
  const errorProps = state.error ? { "aria-invalid": true, "aria-describedby": ERROR_ID } : {};

  return (
    // Safety net: whatever a previous session left in this tab (its «Llegada» search, the queue's
    // view) is gone before anyone signs in.
    <form action={formAction} onSubmit={clearUserTabState} className={authFormClassName} noValidate>
      <Field id="email" label={copy.email} required>
        <Input name="email" type="email" autoComplete="username" defaultValue={state.email} {...errorProps} />
      </Field>
      <Field id="password" label={copy.password} required>
        <PasswordInput name="password" autoComplete="current-password" {...errorProps} />
      </Field>

      {state.error && (
        <div id={ERROR_ID}>
          <Alert tone="error" role="alert">
            {state.error}
          </Alert>
        </div>
      )}

      <Button type="submit" size="lg" fullWidth loading={pending}>
        {pending ? copy.submitting : copy.submit}
      </Button>
    </form>
  );
}
