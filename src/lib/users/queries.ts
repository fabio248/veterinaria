import "server-only";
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
export function getUserDetail(id: string): Promise<UserDetail | null> {
  return prisma.user.findUnique({ where: { id }, select: userDetailSelect });
}

export function listRoleOptions(): Promise<RoleOption[]> {
  return prisma.role.findMany({ select: roleOptionSelect, orderBy: { name: "asc" } });
}
