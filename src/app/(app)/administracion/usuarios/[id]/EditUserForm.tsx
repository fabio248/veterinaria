"use client";

import { useActionState } from "react";
import type { updateUser } from "@/lib/users/actions";
import type { RoleOption, UpdateUserFormState, UserDetail } from "@/lib/users/types";
import { FormField } from "../FormField";
import { FormStatus } from "../FormStatus";
import { RoleSelect } from "../RoleSelect";
import styles from "../users.module.scss";

type BoundUpdateUser = (prev: UpdateUserFormState, formData: FormData) => ReturnType<typeof updateUser>;

export type EditUserFormProps = {
  user: UserDetail;
  roles: RoleOption[];
  /** updateUser bound to this user's id. */
  action: BoundUpdateUser;
};

const initialState: UpdateUserFormState = {};

export function EditUserForm({ user, roles, action }: EditUserFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className={styles.form} noValidate>
      <FormField
        id="name"
        label="Nombre completo"
        errors={errors.name}
        inputProps={{ defaultValue: state.values?.name ?? user.name, autoComplete: "off", required: true }}
      />
      <FormField id="roleId" label="Rol" errors={errors.roleId}>
        <RoleSelect key={state.values?.roleId ?? user.roleId} roles={roles} defaultValue={state.values?.roleId ?? user.roleId} invalid={Boolean(errors.roleId)} />
      </FormField>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={pending}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}
