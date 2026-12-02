"use client";

import { useActionState } from "react";
import { Button, ButtonLink, Field, Input, Select } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { updateUser } from "@/lib/users/actions";
import type { RoleOption, UpdateUserFormState, UserDetail } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import { RoleOptions } from "../RoleOptions";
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
  const roleId = state.values?.roleId ?? user.roleId;

  return (
    <form action={formAction} className={styles.form} noValidate>
      <Field id="name" label="Nombre completo" error={errors.name} required>
        <Input name="name" defaultValue={state.values?.name ?? user.name} autoComplete="off" />
      </Field>
      <Field
        id="roleId"
        label="Rol"
        hint="El rol define qué puede ver y hacer. El cambio queda en la bitácora."
        error={errors.roleId}
        required
      >
        <Select key={roleId} name="roleId" defaultValue={roleId}>
          <RoleOptions roles={roles} />
        </Select>
      </Field>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button type="submit" loading={pending}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </Button>
        <ButtonLink href={ROUTES.admin.users} variant="secondary">
          Cancelar
        </ButtonLink>
      </div>
    </form>
  );
}
