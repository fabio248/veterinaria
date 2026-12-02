"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import type { sendUserPasswordLink } from "@/lib/users/actions";
import type { PasswordLinkFormState } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import styles from "../users.module.scss";

type BoundSendLink = (prev: PasswordLinkFormState) => ReturnType<typeof sendUserPasswordLink>;

export type PasswordLinkFormProps = {
  /** sendUserPasswordLink bound to this user's id. */
  action: BoundSendLink;
  /** False while the invite is pending: the button resends it. */
  hasPassword: boolean;
  /** Deactivated users can't receive a link (they couldn't sign in with it). */
  disabled: boolean;
};

const initialState: PasswordLinkFormState = {};

/** Emails the user a link to create or reset their password. The admin never sees it. */
export function PasswordLinkForm({ action, hasPassword, disabled }: PasswordLinkFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const label = hasPassword ? "Enviar enlace para restablecer" : "Reenviar invitación";

  return (
    <form action={formAction} className={styles.form}>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={pending} disabled={disabled}>
          {pending ? "Enviando…" : label}
        </Button>
      </div>
    </form>
  );
}
