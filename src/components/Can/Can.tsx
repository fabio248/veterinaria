import type { ReactNode } from "react";
import { can } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import type { PermissionKey } from "@/lib/auth/types";

export type CanProps = {
  permission: PermissionKey;
  children: ReactNode;
  /** Rendered instead of children when the permission is missing. */
  fallback?: ReactNode;
};

/**
 * Renders children only if the current user has the permission.
 *
 * Cosmetic only: it hides UI. The server action or route handler behind
 * that UI must still call requirePermission / withPermission.
 */
export async function Can({ permission, children, fallback = null }: CanProps) {
  const user = await getCurrentUser();
  return user && can(user, permission) ? children : fallback;
}
