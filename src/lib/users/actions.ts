"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auditEvent, auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate, runAudited } from "@/lib/audit/audited";
import type { AuditTx } from "@/lib/audit/types";
import { ForbiddenError, requirePermission } from "@/lib/auth/authorize";
import { sendPasswordLink } from "@/lib/auth/password-links";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";
import { ROUTES } from "@/lib/routes";
import { createUserSchema, updateUserSchema } from "./schemas";
import type { CreateUserFormState, PasswordLinkFormState, UpdateUserFormState, UserFormState } from "./types";

const MESSAGES = {
  forbidden: "No tienes permiso para gestionar usuarios.",
  notFound: "El usuario no existe.",
  emailTaken: "Ya existe un usuario con ese correo.",
  selfDeactivate: "No puedes desactivar tu propia cuenta.",
  selfRole: "No puedes cambiar tu propio rol.",
  lastManager: "Debe quedar al menos una persona activa que pueda gestionar usuarios.",
  invalid: "Revisa los campos marcados.",
  linkInactive: "Está desactivado: reactívalo antes de enviarle un enlace.",
  linkFailed: "No se pudo enviar el correo. Inténtalo de nuevo en unos minutos.",
  inviteSent: (email: string) => `Invitación enviada a ${email}.`,
  resetSent: (email: string) =>
    `Enlace enviado a ${email}. Su contraseña actual sigue funcionando hasta que elija una nueva.`,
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
  const data = parsed.data;

  if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) {
    return { error: MESSAGES.invalid, fieldErrors: { email: [MESSAGES.emailTaken] }, values };
  }

  // No password: the person creates it from the emailed invite, so the admin never knows it.
  const user = await runAudited((tx) => auditedCreate(tx, { actor }, "User", data));
  const sent = await deliverPasswordLink(actor, user);

  revalidatePath(ROUTES.admin.users);
  // The detail page says whether the invite went out and can resend it.
  redirect(ROUTES.admin.user(user.id, { invite: sent ? "sent" : "failed" }));
}

/**
 * Emails the invite or reset link and audits it. Returns the kind of link sent, or null when
 * the email failed (logged; the caller tells the admin). Sending can't be rolled back, so the
 * audit row is written once the email is out.
 */
async function deliverPasswordLink(actor: SessionUser, user: { id: string; name: string; email: string }) {
  let kind: Awaited<ReturnType<typeof sendPasswordLink>>;
  try {
    kind = await sendPasswordLink(user);
  } catch (error) {
    console.error("Failed to send password link", error);
    return null;
  }
  await runAudited((tx) =>
    auditEvent(tx, { actor }, { action: "PASSWORD_LINK_SENT", entityType: "User", entityId: user.id }),
  );
  return kind;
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

/** Emails the user a link to create (invite) or reset their password; the admin never sets it. */
export async function sendUserPasswordLink(id: string): Promise<PasswordLinkFormState> {
  const actor = await authorizeManager();
  if (isFormState(actor)) return actor;

  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, active: true } });
  if (!user) return { error: MESSAGES.notFound };
  if (!user.active) return { error: MESSAGES.linkInactive };

  const kind = await deliverPasswordLink(actor, user);
  if (!kind) return { error: MESSAGES.linkFailed };

  revalidatePath(ROUTES.admin.user(id));
  return { success: kind === "invite" ? MESSAGES.inviteSent(user.email) : MESSAGES.resetSent(user.email) };
}
