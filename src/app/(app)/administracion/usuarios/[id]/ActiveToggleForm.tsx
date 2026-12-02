"use client";

import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { formResult } from "@/lib/query/form-result";
import { userMutations } from "@/lib/users/query/users.query";
import { FormStatus } from "../FormStatus";
import styles from "../users.module.scss";

export type ActiveToggleFormProps = {
  userId: string;
  userName: string;
  active: boolean;
};

/** Deactivate (with confirmation) or reactivate a user. */
export function ActiveToggleForm({ userId, userName, active }: ActiveToggleFormProps) {
  const setActive = useMutation(userMutations.setActive(userId));
  const state = formResult(setActive);
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  /** Applies the opposite of the current state: reactivates or deactivates. */
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirming(false);
    if (setActive.isPending) return;
    setActive.mutate(!active);
  }

  if (!active) {
    return (
      <form onSubmit={submit} className={styles.form}>
        <FormStatus state={state} />
        <div className={styles.actions}>
          <Button type="submit" variant="ghost" loading={setActive.isPending}>
            Reactivar usuario
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.form}>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button variant="ghost" onClick={() => setConfirming(true)}>
          Desactivar usuario
        </Button>
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        initialFocusRef={cancelRef}
        title={`¿Desactivar a ${userName}?`}
        description="No podrá iniciar sesión y se cerrarán sus sesiones abiertas. Puedes reactivarlo después."
      >
        <form onSubmit={submit} className={styles["dialog-actions"]}>
          <Button type="submit" variant="ghost" disabled={setActive.isPending}>
            Sí, desactivar
          </Button>
          <Button ref={cancelRef} onClick={() => setConfirming(false)}>
            Cancelar
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
