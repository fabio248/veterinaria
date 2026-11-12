"use client";

import { useActionState } from "react";
import { createUser } from "@/lib/users/actions";
import type { CreateUserFormState, RoleOption } from "@/lib/users/types";
import { FormField } from "../FormField";
import { FormStatus } from "../FormStatus";
import { RoleSelect } from "../RoleSelect";
import styles from "../users.module.scss";

export type CreateUserFormProps = { roles: RoleOption[] };

const initialState: CreateUserFormState = {};

export function CreateUserForm({ roles }: CreateUserFormProps) {
  const [state, formAction, pending] = useActionState(createUser, initialState);
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  return (
    <form action={formAction} className={styles.form} noValidate>
      <FormField id="name" label="Nombre completo" errors={errors.name} inputProps={{ defaultValue: values.name, autoComplete: "off", required: true }} />
      <FormField id="email" label="Correo electrónico" errors={errors.email} inputProps={{ type: "email", defaultValue: values.email, autoComplete: "off", required: true }} />
      <FormField id="roleId" label="Rol" errors={errors.roleId}>
        <RoleSelect key={values.roleId ?? ""} roles={roles} defaultValue={values.roleId} invalid={Boolean(errors.roleId)} />
      </FormField>
      <FormField
        id="password"
        label="Contraseña temporal"
        hint="Mínimo 8 caracteres. Compártela con la persona por un medio seguro."
        errors={errors.password}
        inputProps={{ type: "password", autoComplete: "new-password", required: true }}
      />
      <FormStatus state={state} />
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={pending}>
          {pending ? "Creando…" : "Crear usuario"}
        </button>
      </div>
    </form>
  );
}
