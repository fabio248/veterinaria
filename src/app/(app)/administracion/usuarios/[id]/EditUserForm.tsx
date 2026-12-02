"use client";

import { useMutation } from "@tanstack/react-query";
import { Button, ButtonLink, Field, Input, Select } from "@/components/ui";
import { formResult } from "@/lib/query/form-result";
import { ROUTES } from "@/lib/routes";
import { userMutations } from "@/lib/users/query/users.query";
import type { RoleOption, UserDetail } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import { RoleOptions } from "../RoleOptions";
import styles from "../users.module.scss";

export type EditUserFormProps = {
  user: UserDetail;
  roles: RoleOption[];
};

export function EditUserForm({ user, roles }: EditUserFormProps) {
  const update = useMutation(userMutations.update(user.id));
  const state = formResult(update);
  const errors = state.fieldErrors ?? {};

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;
    update.mutate(new FormData(event.currentTarget));
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <Field id="name" label="Nombre completo" error={errors.name} required>
        <Input name="name" defaultValue={user.name} autoComplete="off" />
      </Field>
      <Field
        id="roleId"
        label="Rol"
        hint="El rol define qué puede ver y hacer. El cambio queda en la bitácora."
        error={errors.roleId}
        required
      >
        <Select name="roleId" defaultValue={user.roleId}>
          <RoleOptions roles={roles} />
        </Select>
      </Field>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button type="submit" loading={update.isPending}>
          {update.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
        <ButtonLink href={ROUTES.admin.users} variant="secondary">
          Cancelar
        </ButtonLink>
      </div>
    </form>
  );
}
