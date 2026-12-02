import "server-only";
import { randomBytes } from "node:crypto";
import { sendEmail } from "@/lib/email/send";
import { passwordLinkEmail, type PasswordLinkKind } from "@/lib/email/templates";
import { prisma } from "@/lib/prisma";
import { ROUTES } from "@/lib/routes";
import { appOrigin } from "./auth";

/**
 * Emailed links to create (invite) or reset a password. The admin never sees or sets the
 * password: they send a link and the person chooses it.
 *
 * Tokens are stored the way Better Auth stores its own reset tokens, so `auth.api.resetPassword`
 * consumes them (hashing, one-time use, session revocation, creating the credential account on
 * a first password). We create them here instead of through `requestPasswordReset` because
 * Better Auth swallows errors from its email callback, and the admin must know when Gmail
 * failed. Keep TOKEN_PREFIX in sync with better-auth/dist/api/routes/password.mjs.
 */
const TOKEN_PREFIX = "reset-password:";

/** Long enough for an invite read the next working day; one use only. */
export const PASSWORD_LINK_TTL_HOURS = 48;

type LinkUser = { id: string; name: string; email: string };

/** Whether the user has set a password yet (invited users have none). */
export async function hasPassword(userId: string): Promise<boolean> {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "credential", password: { not: null } },
    select: { id: true },
  });
  return account !== null;
}

/** Removes the user's outstanding links, so only the newest one works. */
async function revokePasswordLinks(userId: string) {
  await prisma.verification.deleteMany({ where: { identifier: { startsWith: TOKEN_PREFIX }, value: userId } });
}

/**
 * Emails `user` a link to create their password (no password yet) or reset it, replacing any
 * earlier link. Throws when the email can't be sent; the new link is then removed.
 * Callers authorize and audit.
 */
export async function sendPasswordLink(user: LinkUser): Promise<PasswordLinkKind> {
  if (!appOrigin) throw new Error("BETTER_AUTH_URL is unset: can't build an absolute link.");
  // Independent reads/writes (accounts vs. verification rows), outside any transaction.
  const [userHasPassword] = await Promise.all([hasPassword(user.id), revokePasswordLinks(user.id)]);
  const kind: PasswordLinkKind = userHasPassword ? "reset" : "invite";

  const token = randomBytes(32).toString("base64url");
  await prisma.verification.create({
    data: {
      identifier: `${TOKEN_PREFIX}${token}`,
      value: user.id,
      expiresAt: new Date(Date.now() + PASSWORD_LINK_TTL_HOURS * 60 * 60 * 1000),
    },
  });

  const url = new URL(ROUTES.setPassword(token), appOrigin).href;
  try {
    await sendEmail(user.email, passwordLinkEmail(kind, { name: user.name, url, expiresInHours: PASSWORD_LINK_TTL_HOURS }));
  } catch (error) {
    await revokePasswordLinks(user.id);
    throw error;
  }
  return kind;
}

/** The active user a valid, unexpired link belongs to, or null. Reading doesn't consume it. */
export async function findPasswordLinkUser(token: string): Promise<(LinkUser & { kind: PasswordLinkKind }) | null> {
  if (!token) return null;
  const link = await prisma.verification.findFirst({
    where: { identifier: `${TOKEN_PREFIX}${token}`, expiresAt: { gt: new Date() } },
    select: { value: true },
  });
  if (!link) return null;

  const [user, userHasPassword] = await Promise.all([
    prisma.user.findFirst({
      where: { id: link.value, active: true },
      select: { id: true, name: true, email: true },
    }),
    hasPassword(link.value),
  ]);
  if (!user) return null;
  return { ...user, kind: userHasPassword ? "reset" : "invite" };
}
