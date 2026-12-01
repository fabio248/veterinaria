"use client";

import { useActionState } from "react";
import { Button, Field, Input, PasswordInput, Select } from "@/components/ui";
import { createUser } from "@/lib/users/actions";
import type { CreateUserFormState, RoleOption } from "@/lib/users/types";
import { FormStatus } from "../FormStatus";
import { RoleOptions } from "../RoleOptions";
import styles from "../users.module.scss";

export type CreateUserFormProps = { roles: RoleOption[] };

const initialState: CreateUserFormState = {};

export function CreateUserForm({ roles }: CreateUserFormProps) {
  const [state, formAction, pending] = useActionState(createUser, initialState);
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  return (
    <form action={formAction} className={styles.form} noValidate>
      <Field id="name" label="Nombre completo" error={errors.name} required>
        <Input name="name" defaultValue={values.name} autoComplete="off" />
      </Field>
      <Field id="email" label="Correo electrónico" error={errors.email} required>
        <Input name="email" type="email" defaultValue={values.email} autoComplete="off" />
      </Field>
      <Field id="roleId" label="Rol" error={errors.roleId} required>
        <Select key={values.roleId ?? ""} name="roleId" defaultValue={values.roleId ?? ""}>
          <RoleOptions roles={roles} />
        </Select>
      </Field>
      <Field
        id="password"
        label="Contraseña temporal"
        hint="Mínimo 8 caracteres. Compártela con la persona por un medio seguro."
        error={errors.password}
        required
      >
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <FormStatus state={state} />
      <div className={styles.actions}>
        <Button type="submit" loading={pending}>
          {pending ? "Creando…" : "Crear usuario"}
        </Button>
      </div>
    </form>
  );
}
