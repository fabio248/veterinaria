import { z } from "zod";

const name = z.string("Escribe el nombre.").trim().min(1, "Escribe el nombre.").max(120, "Máximo 120 caracteres.");
const roleId = z.string("Elige un rol.").min(1, "Elige un rol.");
/** Same bounds as Better Auth's defaults (minPasswordLength 8, maxPasswordLength 128). */
const password = z
  .string("Escribe una contraseña.")
  .min(8, "Mínimo 8 caracteres.")
  .max(128, "Máximo 128 caracteres.");

/** The admin form: no password, the person creates it from the emailed invite. */
export const createUserSchema = z.object({
  name,
  email: z.email("Escribe un correo válido.").trim().toLowerCase(),
  roleId,
});

/** `npm run admin:create`: the first admin has no one to invite them, so they type a password. */
export const bootstrapAdminSchema = createUserSchema.extend({ password });

export const updateUserSchema = z.object({ name, roleId });

const confirmPassword = z.string("Repite la contraseña.");
const passwordsMatch = (data: { password: string; confirmPassword: string }) => data.password === data.confirmPassword;
const mismatch = { message: "Las contraseñas no coinciden.", path: ["confirmPassword"] };

/** Setting a password from an emailed link. */
export const setPasswordSchema = z.object({ password, confirmPassword }).refine(passwordsMatch, mismatch);

/** A signed-in user changing their own password. */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string("Escribe tu contraseña actual.").min(1, "Escribe tu contraseña actual."),
    password,
    confirmPassword,
  })
  .refine(passwordsMatch, mismatch);
