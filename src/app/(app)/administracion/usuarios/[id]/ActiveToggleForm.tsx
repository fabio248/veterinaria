"use client";

import { useActionState, useRef, useState } from "react";
import { Button, Dialog } from "@/components/ui";
import type { setUserActive } from "@/lib/users/actions";
import type { UserFormState } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import styles from "../users.module.scss";

type BoundSetActive = (prev: UserFormState) => ReturnType<typeof setUserActive>;

export type ActiveToggleFormProps = {
  userName: string;
  active: boolean;
  /** setUserActive bound to this user's id and the target state (!active). */
  action: BoundSetActive;
};

const initialState: UserFormState = {};

/** Deactivate (with confirmation) or reactivate a user. */
export function ActiveToggleForm({ userName, active, action }: ActiveToggleFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  if (!active) {
    return (
      <form action={formAction} className={styles.form}>
        <FormStatus state={state} />
        <div className={styles.actions}>
          <Button type="submit" variant="ghost" loading={pending}>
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
        <form action={formAction} onSubmit={() => setConfirming(false)} className={styles["dialog-actions"]}>
          <Button type="submit" variant="ghost" disabled={pending}>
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
