"use client";

import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { formResult } from "@/lib/query/form-result";
import { userMutations } from "@/lib/users/query/users.query";
import { FormStatus } from "../FormStatus";
import styles from "../users.module.scss";

export type PasswordLinkFormProps = {
  userId: string;
  /** False while the invite is pending: the button resends it. */
  hasPassword: boolean;
  /** Deactivated users can't receive a link (they couldn't sign in with it). */
  disabled: boolean;
};

/** Emails the user a link to create or reset their password. The admin never sees it. */
export function PasswordLinkForm({ userId, hasPassword, disabled }: PasswordLinkFormProps) {
  const send = useMutation(userMutations.sendPasswordLink(userId));
  const label = hasPassword ? "Enviar enlace para restablecer" : "Reenviar invitación";

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (send.isPending) return;
    send.mutate();
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <FormStatus state={formResult(send)} />
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={send.isPending} disabled={disabled}>
          {send.isPending ? "Enviando…" : label}
        </Button>
      </div>
    </form>
  );
}
