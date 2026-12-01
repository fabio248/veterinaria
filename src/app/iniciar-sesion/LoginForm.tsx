"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, PasswordInput } from "@/components/ui";
import { login } from "./actions";
import styles from "./page.module.scss";
import type { LoginFormState } from "./types";

const initialState: LoginFormState = {};
const ERROR_ID = "login-error";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);
  // One message for both fields: the server doesn't say which one was wrong.
  const errorProps = state.error ? { "aria-invalid": true, "aria-describedby": ERROR_ID } : {};

  return (
    <form action={formAction} className={styles.form} noValidate>
      <Field id="email" label="Correo electrónico" required>
        <Input name="email" type="email" autoComplete="username" defaultValue={state.email} {...errorProps} />
      </Field>
      <Field id="password" label="Contraseña" required>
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
        {pending ? "Iniciando sesión…" : "Iniciar sesión"}
      </Button>
    </form>
  );
}
