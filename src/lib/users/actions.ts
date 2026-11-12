"use server";

import { hashPassword } from "better-auth/crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auditEvent, auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate, runAudited } from "@/lib/audit/audited";
import type { AuditTx } from "@/lib/audit/types";
import { ForbiddenError, requirePermission } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";
import { ROUTES } from "@/lib/routes";
import { createUserSchema, resetPasswordSchema, updateUserSchema } from "./schemas";
import type { CreateUserFormState, ResetPasswordFormState, UpdateUserFormState, UserFormState } from "./types";

const MESSAGES = {
  forbidden: "No tienes permiso para gestionar usuarios.",
  notFound: "El usuario no existe.",
  emailTaken: "Ya existe un usuario con ese correo.",
  selfDeactivate: "No puedes desactivar tu propia cuenta.",
  selfRole: "No puedes cambiar tu propio rol.",
  lastManager: "Debe quedar al menos una persona activa que pueda gestionar usuarios.",
  invalid: "Revisa los campos marcados.",
} as const;

/** Business-rule violation shown to the admin as a form error. */
class UserRuleError extends Error {}

/** The acting admin, or a form error state when the permission is missing. */
async function authorizeManager(): Promise<SessionUser | UserFormState> {
  try {
    return await requirePermission("users:manage");
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: MESSAGES.forbidden };
    throw error; // login redirect
  }
}

function isFormState(value: SessionUser | UserFormState): value is UserFormState {
  return !("permissions" in value);
}

/** Runs an audited transaction, turning rule violations into form errors. */
async function runUserChange(fn: (tx: AuditTx) => Promise<void>): Promise<UserFormState | undefined> {
  try {
    await runAudited(fn);
    return undefined;
  } catch (error) {
    if (error instanceof UserRuleError) return { error: error.message };
    throw error;
  }
}

/** Whether the role grants user management (checked by permission, not role key). */
async function roleCanManageUsers(tx: AuditTx, roleId: string) {
  const grant = await tx.rolePermission.findFirst({
    where: { roleId, permission: { key: "users:manage" } },
    select: { roleId: true },
  });
  return grant !== null;
}

/** Throws unless another active user keeps `users:manage` after `userId` loses it. */
async function assertAnotherActiveManager(tx: AuditTx, userId: string) {
  const others = await tx.user.count({
    where: {
      id: { not: userId },
      active: true,
      role: { permissions: { some: { permission: { key: "users:manage" } } } },
    },
  });
  if (others === 0) throw new UserRuleError(MESSAGES.lastManager);
}

export async function createUser(_prev: CreateUserFormState, formData: FormData): Promise<CreateUserFormState> {
  const actor = await authorizeManager();
  if (isFormState(actor)) return actor;

  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    roleId: String(formData.get("roleId") ?? ""),
  };
  const parsed = createUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: MESSAGES.invalid, fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const { password, ...data } = parsed.data;

  if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) {
    return { error: MESSAGES.invalid, fieldErrors: { email: [MESSAGES.emailTaken] }, values };
  }

  const passwordHash = await hashPassword(password);
  await runAudited(async (tx) => {
    const user = await auditedCreate(tx, { actor }, "User", data);
    await tx.account.create({
      data: { userId: user.id, accountId: user.id, providerId: "credential", password: passwordHash },
    });
  });

  revalidatePath(ROUTES.admin.users);
  redirect(ROUTES.admin.users);
}

export async function updateUser(
  id: string,
  _prev: UpdateUserFormState,
  formData: FormData,
): Promise<UpdateUserFormState> {
  const actor = await authorizeManager();
  if (isFormState(actor)) return actor;

  const values = { name: String(formData.get("name") ?? ""), roleId: String(formData.get("roleId") ?? "") };
  const parsed = updateUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: MESSAGES.invalid, fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }

  const failure = await runUserChange(async (tx) => {
    const current = await tx.user.findUnique({ where: { id }, select: { roleId: true, active: true } });
    if (!current) throw new UserRuleError(MESSAGES.notFound);

    const roleChanged = current.roleId !== parsed.data.roleId;
    if (roleChanged) {
      if (id === actor.id) throw new UserRuleError(MESSAGES.selfRole);
      const losesManage =
        current.active &&
        (await roleCanManageUsers(tx, current.roleId)) &&
        !(await roleCanManageUsers(tx, parsed.data.roleId));
      if (losesManage) await assertAnotherActiveManager(tx, id);
    }

    await auditedUpdate(tx, { actor }, "User", id, parsed.data, {
      action: roleChanged ? "ROLE_CHANGE" : "UPDATE",
    });
  });
  if (failure) return { ...failure, values };

  revalidatePath(ROUTES.admin.users, "layout");
  return { success: "Cambios guardados." };
}

export async function setUserActive(id: string, active: boolean): Promise<UserFormState> {
  const actor = await authorizeManager();
  if (isFormState(actor)) return actor;

  const failure = await runUserChange(async (tx) => {
    if (!active) {
      if (id === actor.id) throw new UserRuleError(MESSAGES.selfDeactivate);
      const target = await tx.user.findUnique({ where: { id }, select: { roleId: true, active: true } });
      if (!target) throw new UserRuleError(MESSAGES.notFound);
      if (target.active && (await roleCanManageUsers(tx, target.roleId))) {
        await assertAnotherActiveManager(tx, id);
      }
      await auditedDeactivate(tx, { actor }, "User", id);
      // Revoke access immediately: their open sessions stop working.
      await tx.session.deleteMany({ where: { userId: id } });
    } else {
      await auditedReactivate(tx, { actor }, "User", id);
    }
  });
  if (failure) return failure;

  revalidatePath(ROUTES.admin.users, "layout");
  return { success: active ? "Usuario reactivado." : "Usuario desactivado." };
}

export async function resetUserPassword(
  id: string,
  _prev: ResetPasswordFormState,
  formData: FormData,
): Promise<ResetPasswordFormState> {
  const actor = await authorizeManager();
  if (isFormState(actor)) return actor;

  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: MESSAGES.invalid, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const passwordHash = await hashPassword(parsed.data.password);

  const failure = await runUserChange(async (tx) => {
    const user = await tx.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) throw new UserRuleError(MESSAGES.notFound);

    const credential = await tx.account.findFirst({
      where: { userId: id, providerId: "credential" },
      select: { id: true },
    });
    if (credential) {
      await tx.account.update({ where: { id: credential.id }, data: { password: passwordHash } });
    } else {
      await tx.account.create({ data: { userId: id, accountId: id, providerId: "credential", password: passwordHash } });
    }
    // The old password may be known to someone else: sign them out everywhere.
    await tx.session.deleteMany({ where: { userId: id } });
    await auditEvent(tx, { actor }, { action: "PASSWORD_RESET", entityType: "User", entityId: id });
  });
  if (failure) return failure;

  return { success: "Contraseña restablecida. Comparte la nueva contraseña temporal con la persona." };
}
