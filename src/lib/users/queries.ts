import "server-only";
import { hasPassword } from "@/lib/auth/password-links";
import { prisma } from "@/lib/prisma";
import {
  roleOptionSelect,
  userDetailSelect,
  userListSelect,
  type RoleOption,
  type UserDetail,
  type UserListItem,
} from "./types";

/** Callers must have checked `users:read`. */
export function listUsers(): Promise<UserListItem[]> {
  return prisma.user.findMany({
    select: userListSelect,
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

/** Callers must have checked `users:manage`. */
export async function getUserDetail(id: string): Promise<UserDetail | null> {
  const [user, userHasPassword] = await Promise.all([
    prisma.user.findUnique({ where: { id }, select: userDetailSelect }),
    hasPassword(id),
  ]);
  return user && { ...user, hasPassword: userHasPassword };
}

export function listRoleOptions(): Promise<RoleOption[]> {
  return prisma.role.findMany({ select: roleOptionSelect, orderBy: { name: "asc" } });
}
