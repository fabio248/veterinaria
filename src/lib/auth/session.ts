import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { auth } from "./auth";
import { PERMISSIONS } from "./permissions";
import { sessionUserSelect, type PermissionKey, type SessionUser } from "./types";

const sessionUserWithPermissionsSelect = {
  ...sessionUserSelect,
  role: {
    select: {
      ...sessionUserSelect.role.select,
      permissions: { select: { permission: { select: { key: true } } } },
    },
  },
} as const;

function isPermissionKey(key: string): key is PermissionKey {
  return Object.hasOwn(PERMISSIONS, key);
}

/**
 * The signed-in user with their permissions, or null when there is no valid
 * session or the user is deactivated. Cached per request.
 *
 * This is the real authentication check; the proxy only checks that a
 * session cookie exists.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: sessionUserWithPermissionsSelect,
  });
  if (!user?.active) return null;

  const { permissions, ...role } = user.role;
  return {
    ...user,
    role,
    permissions: permissions.map((p) => p.permission.key).filter(isPermissionKey),
  };
});
