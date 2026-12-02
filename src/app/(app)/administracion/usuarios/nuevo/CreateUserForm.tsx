"use client";

import { useMutation } from "@tanstack/react-query";
import { Button, ButtonLink, Field, Input, Select } from "@/components/ui";
import { formResult } from "@/lib/query/form-result";
import { ROUTES } from "@/lib/routes";
import { userMutations } from "@/lib/users/query/users.query";
import type { RoleOption } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import { RoleOptions } from "../RoleOptions";
import styles from "../users.module.scss";

export type CreateUserFormProps = { roles: RoleOption[] };

/** On success the action redirects to the new user's page; it only answers with errors. */
export function CreateUserForm({ roles }: CreateUserFormProps) {
  const create = useMutation(userMutations.create());
  const state = formResult(create);
  const errors = state.fieldErrors ?? {};

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    create.mutate(new FormData(event.currentTarget));
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <Field id="name" label="Nombre completo" error={errors.name} required>
        <Input name="name" autoComplete="off" />
      </Field>
      <Field
        id="email"
        label="Correo electrónico"
        hint="Le enviaremos aquí la invitación para crear su contraseña."
        error={errors.email}
        required
      >
        <Input name="email" type="email" autoComplete="off" />
      </Field>
      <Field id="roleId" label="Rol" error={errors.roleId} required>
        <Select name="roleId" defaultValue="">
          <RoleOptions roles={roles} />
        </Select>
      </Field>
      <FormStatus state={state} />
      <div className={styles["form-actions"]}>
        <Button type="submit" size="lg" loading={create.isPending}>
          {create.isPending ? "Creando…" : "Crear usuario"}
        </Button>
        <ButtonLink href={ROUTES.admin.users} variant="ghost">
          Cancelar
        </ButtonLink>
      </div>
    </form>
  );
}
