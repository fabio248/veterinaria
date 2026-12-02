import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { logSecurityEvent } from "@/lib/audit/security-events";
import { prisma } from "@/lib/prisma";
import { clientIp, userAgent } from "@/lib/request";
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from "./login-rate-limit";

const SIGN_IN_PATH = "/sign-in/email";

/**
 * Origins of the current Vercel deployment: its unique URL and its branch URL.
 * Preview URLs change with every deploy, so they can't be set in BETTER_AUTH_URL.
 * Empty outside Vercel.
 */
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
  .filter((host): host is string => Boolean(host))
  .map((host) => `https://${host}`);

/** Rate-limit key for the client IP. */
function ipKey(headers: Headers | undefined) {
  return clientIp(headers) ?? "unknown";
}

function signInEmail(body: unknown) {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" ? email : undefined;
}

/**
 * Public origin of the app, for absolute links in emails. Production and local dev set
 * BETTER_AUTH_URL; Vercel previews fall back to their own URL.
 */
export const appOrigin: string | undefined = process.env.BETTER_AUTH_URL ?? vercelOrigins[0];

export const auth = betterAuth({
  baseURL: appOrigin,
  trustedOrigins: vercelOrigins,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Accounts are created by an admin only.
    disableSignUp: true,
    // A password set through an emailed link signs the person out everywhere.
    revokeSessionsOnPasswordReset: true,
  },
  // Password links are created and consumed only by our own server actions
  // (src/lib/auth/password-links.ts), which authorize and audit them. Not over HTTP.
  disabledPaths: ["/request-password-reset", "/reset-password"],
  user: {
    additionalFields: {
      roleId: { type: "string", required: true, input: false },
      active: { type: "boolean", required: false, defaultValue: true, input: false },
    },
  },
  session: {
    // No cookie cache: every request reads the session row, so deleting a
    // user's sessions or deactivating them takes effect immediately.
    cookieCache: { enabled: false },
  },
  advanced: {
    database: { generateId: "uuid" },
  },
  rateLimit: {
    // Per-IP limit on all auth endpoints, in every environment.
    enabled: true,
    customRules: {
      [SIGN_IN_PATH]: { window: 60, max: 10 },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Deactivated users can't obtain a session, whatever the login method.
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { active: true },
          });
          if (!user?.active) {
            throw new APIError("FORBIDDEN", { message: "ACCOUNT_DEACTIVATED" });
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN_PATH) return;
      const email = signInEmail(ctx.body);
      if (email && isLoginBlocked(email, ipKey(ctx.headers))) {
        throw new APIError("TOO_MANY_REQUESTS", { message: "TOO_MANY_ATTEMPTS" });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN_PATH) return;
      const email = signInEmail(ctx.body);
      if (!email) return;
      const ip = ipKey(ctx.headers);
      const newSession = ctx.context.newSession;
      const metadata = { ip: clientIp(ctx.headers), userAgent: userAgent(ctx.headers) };

      if (newSession) {
        clearLoginFailures(email, ip);
        await logSecurityEvent({
          action: "LOGIN",
          entityId: newSession.user.id,
          actorId: newSession.user.id,
          ...metadata,
        });
        return;
      }

      recordLoginFailure(email, ip);
      const normalizedEmail = email.trim().toLowerCase();
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });
      await logSecurityEvent({
        action: "LOGIN_FAILED",
        entityId: user?.id ?? normalizedEmail,
        actorId: null,
        ...metadata,
      });
    }),
  },
  // Must be last: lets server actions set the session cookie.
  plugins: [nextCookies()],
});
