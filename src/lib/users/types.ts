import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { createUserSchema, resetPasswordSchema, updateUserSchema } from "./schemas";

export const userListSelect = {
  id: true,
  name: true,
  email: true,
  active: true,
  role: { select: { name: true } },
} satisfies Prisma.UserSelect;

export type UserListItem = Prisma.UserGetPayload<{ select: typeof userListSelect }>;

export const userDetailSelect = {
  id: true,
  name: true,
  email: true,
  active: true,
  roleId: true,
} satisfies Prisma.UserSelect;

export type UserDetail = Prisma.UserGetPayload<{ select: typeof userDetailSelect }>;

export const roleOptionSelect = { id: true, name: true } satisfies Prisma.RoleSelect;

export type RoleOption = Prisma.RoleGetPayload<{ select: typeof roleOptionSelect }>;

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Result of a user-management form action. */
export type UserFormState<Field extends string = string> = {
  error?: string;
  fieldErrors?: Partial<Record<Field, string[]>>;
  /** Submitted values echoed back after an error (never passwords). */
  values?: Partial<Record<Field, string>>;
  success?: string;
};

export type CreateUserFormState = UserFormState<keyof CreateUserInput>;
export type UpdateUserFormState = UserFormState<keyof UpdateUserInput>;
export type ResetPasswordFormState = UserFormState<keyof ResetPasswordInput>;
