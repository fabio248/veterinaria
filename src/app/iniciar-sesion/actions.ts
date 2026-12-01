"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import { ROUTES } from "@/lib/routes";
import type { LoginFormState } from "./types";

const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1),
});

const MESSAGES = {
  invalid: "Correo o contraseña incorrectos.",
  deactivated: "Tu cuenta está desactivada. Contacta a la administración.",
  tooMany: "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.",
  unexpected: "No se pudo iniciar sesión. Inténtalo de nuevo.",
} as const;

function errorMessage(error: unknown) {
  if (!isAPIError(error)) return MESSAGES.unexpected;
  if (error.status === "TOO_MANY_REQUESTS") return MESSAGES.tooMany;
  if (error.status === "FORBIDDEN" && error.body?.message === "ACCOUNT_DEACTIVATED") {
    return MESSAGES.deactivated;
  }
  if (error.status === "UNAUTHORIZED" || error.status === "BAD_REQUEST") return MESSAGES.invalid;
  return MESSAGES.unexpected;
}

export async function login(_prev: LoginFormState, formData: FormData): Promise<LoginFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: MESSAGES.invalid, email };

  try {
    await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (!isAPIError(error)) console.error("Unexpected login error", error);
    return { error: errorMessage(error), email };
  }

  redirect(ROUTES.home);
}
