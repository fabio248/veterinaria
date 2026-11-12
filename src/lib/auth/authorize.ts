import "server-only";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { ROUTES } from "@/lib/routes";
import { getCurrentUser } from "./session";
import type { AuthorizedRouteHandler, PermissionKey, SessionUser } from "./types";

/** Thrown when an authenticated user lacks a permission. */
export class ForbiddenError extends Error {
  readonly permission: PermissionKey;

  constructor(permission: PermissionKey) {
    super(`Missing permission: ${permission}`);
    this.name = "ForbiddenError";
    this.permission = permission;
  }
}

/** Whether the user has the permission. Never check role keys instead. */
export function can(user: SessionUser, permission: PermissionKey): boolean {
  return user.permissions.includes(permission);
}

/**
 * The signed-in user. Redirects to the login page when there is no valid
 * session. Use in pages, layouts and server actions.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(ROUTES.login);
  return user;
}

/**
 * The signed-in user, if they have the permission. Redirects to login when
 * there is no session and throws ForbiddenError when the permission is
 * missing. Every mutation (server action) must call this first.
 */
export async function requirePermission(permission: PermissionKey): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, permission)) throw new ForbiddenError(permission);
  return user;
}

/**
 * Like requirePermission, for pages and layouts: redirects to the
 * "sin acceso" page instead of throwing.
 */
export async function requirePagePermission(permission: PermissionKey): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, permission)) redirect(ROUTES.forbidden);
  return user;
}

/**
 * Wraps a route handler: responds 401 without a valid session and 403 without
 * the permission; otherwise calls the handler with the user.
 */
export function withPermission<Context>(
  permission: PermissionKey,
  handler: AuthorizedRouteHandler<Context>,
) {
  return async (request: NextRequest, context: Context): Promise<Response> => {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!can(user, permission)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return handler(request, context, user);
  };
}
