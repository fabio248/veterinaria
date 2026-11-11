"use client";

import { useActionState, useRef } from "react";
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
  const dialogRef = useRef<HTMLDialogElement>(null);

  if (!active) {
    return (
      <form action={formAction} className={styles.form}>
        <FormStatus state={state} />
        <div className={styles.actions}>
          <button type="submit" className={styles.ghost} disabled={pending}>
            Reactivar usuario
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.form}>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <button type="button" className={styles.ghost} onClick={() => dialogRef.current?.showModal()}>
          Desactivar usuario
        </button>
      </div>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="deactivate-title">
        <h2 id="deactivate-title">¿Desactivar a {userName}?</h2>
        <p>No podrá iniciar sesión y se cerrarán sus sesiones abiertas. Puedes reactivarlo después.</p>
        <form action={formAction} onSubmit={() => dialogRef.current?.close()} className={styles.actions}>
          <button type="submit" className={styles.ghost} disabled={pending}>
            Sí, desactivar
          </button>
          <button type="button" className={styles.primary} onClick={() => dialogRef.current?.close()}>
            Cancelar
          </button>
        </form>
      </dialog>
    </div>
  );
}
