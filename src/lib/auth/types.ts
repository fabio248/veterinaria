import type { NextRequest } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import type { PERMISSIONS, ROLE_KEYS } from "./permissions";

export type PermissionKey = keyof typeof PERMISSIONS;
export type RoleKey = (typeof ROLE_KEYS)[number];

/** A role as declared in code and synced into the database by the seed. */
export type RoleDefinition = {
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
};

export const sessionUserSelect = {
  id: true,
  name: true,
  email: true,
  active: true,
  role: { select: { key: true, name: true } },
} satisfies Prisma.UserSelect;

type SessionUserRecord = Prisma.UserGetPayload<{
  select: typeof sessionUserSelect;
}>;

/** The authenticated user as seen by the app on every request. */
export type SessionUser = SessionUserRecord & { permissions: PermissionKey[] };

/** A route handler that runs only after the permission check passed. */
export type AuthorizedRouteHandler<Context> = (
  request: NextRequest,
  context: Context,
  user: SessionUser,
) => Promise<Response>;
