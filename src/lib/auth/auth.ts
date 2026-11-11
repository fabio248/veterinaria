import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/prisma";
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from "./login-rate-limit";

const SIGN_IN_PATH = "/sign-in/email";

/** Client IP as forwarded by the platform proxy (Railway sets x-forwarded-for). */
function clientIp(headers: Headers | undefined) {
  return headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function signInEmail(body: unknown) {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" ? email : undefined;
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Accounts are created by an admin only.
    disableSignUp: true,
  },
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
      if (email && isLoginBlocked(email, clientIp(ctx.headers))) {
        throw new APIError("TOO_MANY_REQUESTS", { message: "TOO_MANY_ATTEMPTS" });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN_PATH) return;
      const email = signInEmail(ctx.body);
      if (!email) return;
      const ip = clientIp(ctx.headers);
      if (ctx.context.newSession) clearLoginFailures(email, ip);
      else recordLoginFailure(email, ip);
    }),
  },
  // Must be last: lets server actions set the session cookie.
  plugins: [nextCookies()],
});
