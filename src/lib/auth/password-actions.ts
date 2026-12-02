"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logSecurityEvent } from "@/lib/audit/security-events";
import { auditEvent, runAudited } from "@/lib/audit/audited";
import { clientIp, userAgent } from "@/lib/request";
import { ROUTES } from "@/lib/routes";
import { changePasswordSchema, setPasswordSchema } from "@/lib/users/schemas";
import type { ChangePasswordFormState, SetPasswordFormState } from "@/lib/users/types";
import { auth } from "./auth";
import { requireUser } from "./authorize";
import { findPasswordLinkUser } from "./password-links";

const MESSAGES = {
  invalid: "Revisa los campos marcados.",
  linkExpired: "Este enlace venció o ya se usó. Pídele a la administración que te envíe uno nuevo.",
  wrongCurrent: "La contraseña actual no es correcta.",
  noPassword: "Tu cuenta aún no tiene contraseña. Usa el enlace de tu invitación.",
  changed: "Contraseña actualizada. Cerramos tus sesiones en otros dispositivos.",
} as const;

/**
 * Public: sets the password of the user an invite or reset link belongs to. The token is the
 * authorization (one use, expires; see password-links.ts). Better Auth consumes it, hashes the
 * password, creates the credential account on a first password and revokes the user's sessions.
 */
export async function setPasswordWithLink(
  token: string,
  _prev: SetPasswordFormState,
  formData: FormData,
): Promise<SetPasswordFormState> {
  const parsed = setPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: MESSAGES.invalid, fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const user = await findPasswordLinkUser(token);
  if (!user) return { error: MESSAGES.linkExpired };

  const requestHeaders = await headers();
  try {
    await auth.api.resetPassword({ body: { newPassword: parsed.data.password, token }, headers: requestHeaders });
  } catch (error) {
    // INVALID_TOKEN: used or expired between the lookup and now.
    if (isAPIError(error) && error.status === "BAD_REQUEST") return { error: MESSAGES.linkExpired };
    throw error;
  }

  // The auth library did the write, so this is logged like a login: no session user yet.
  await logSecurityEvent({
    action: "PASSWORD_CHANGE",
    entityId: user.id,
    actorId: user.id,
    ip: clientIp(requestHeaders),
    userAgent: userAgent(requestHeaders),
  });
  redirect(ROUTES.loginAfterPasswordSet);
}

/** The signed-in user changes their own password; their other sessions are signed out. */
export async function changeOwnPassword(
  _prev: ChangePasswordFormState,
  formData: FormData,
): Promise<ChangePasswordFormState> {
  // Own account: any signed-in user, no permission needed.
  const user = await requireUser();

  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: MESSAGES.invalid, fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const requestHeaders = await headers();
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current) redirect(ROUTES.login);

  try {
    // Not `revokeOtherSessions`: Better Auth would replace this session's cookie too, and the
    // page re-rendered after this action still sends the old one, bouncing through the login.
    await auth.api.changePassword({
      body: { currentPassword: parsed.data.currentPassword, newPassword: parsed.data.password },
      headers: requestHeaders,
    });
  } catch (error) {
    if (isAPIError(error) && error.body?.code === "INVALID_PASSWORD") {
      return { error: MESSAGES.invalid, fieldErrors: { currentPassword: [MESSAGES.wrongCurrent] } };
    }
    if (isAPIError(error) && error.body?.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return { error: MESSAGES.noPassword };
    throw error;
  }

  // The hash lives in the account table and is never logged: only the event. Other devices
  // are signed out; this one keeps its session.
  await runAudited(async (tx) => {
    await auditEvent(tx, { actor: user }, { action: "PASSWORD_CHANGE", entityType: "User", entityId: user.id });
    await tx.session.deleteMany({ where: { userId: user.id, id: { not: current.session.id } } });
  });
  return { success: MESSAGES.changed };
}
