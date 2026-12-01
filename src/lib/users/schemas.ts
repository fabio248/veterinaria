import { z } from "zod";

const name = z.string("Escribe el nombre.").trim().min(1, "Escribe el nombre.").max(120, "Máximo 120 caracteres.");
const roleId = z.string("Elige un rol.").min(1, "Elige un rol.");
const password = z
  .string("Escribe una contraseña.")
  .min(8, "Mínimo 8 caracteres.")
  .max(128, "Máximo 128 caracteres.");

export const createUserSchema = z.object({
  name,
  email: z.email("Escribe un correo válido.").trim().toLowerCase(),
  roleId,
  password,
});

export const updateUserSchema = z.object({ name, roleId });

export const resetPasswordSchema = z.object({ password });
