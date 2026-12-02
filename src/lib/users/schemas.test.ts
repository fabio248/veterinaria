import { describe, expect, it } from "vitest";
import { z } from "zod";
import { changePasswordSchema, createUserSchema, setPasswordSchema } from "./schemas";

function fieldErrors(result: { error?: z.ZodError }): Record<string, string[] | undefined> {
  return result.error ? z.flattenError(result.error).fieldErrors : {};
}

describe("createUserSchema", () => {
  it("takes no password: the person creates it from the invite", () => {
    const parsed = createUserSchema.parse({ name: "Ana", email: "Ana@Example.com", roleId: "r1", password: "x" });

    expect(parsed).toEqual({ name: "Ana", email: "ana@example.com", roleId: "r1" });
  });
});

describe("setPasswordSchema", () => {
  it("accepts matching passwords of at least 8 characters", () => {
    expect(setPasswordSchema.safeParse({ password: "segura123", confirmPassword: "segura123" }).success).toBe(true);
  });

  it("reports a mismatch on the confirmation field", () => {
    const result = setPasswordSchema.safeParse({ password: "segura123", confirmPassword: "segura124" });

    expect(fieldErrors(result)).toEqual({ confirmPassword: ["Las contraseñas no coinciden."] });
  });

  it("rejects a short password", () => {
    const result = setPasswordSchema.safeParse({ password: "corta", confirmPassword: "corta" });

    expect(fieldErrors(result).password).toEqual(["Mínimo 8 caracteres."]);
  });
});

describe("changePasswordSchema", () => {
  it("requires the current password", () => {
    const result = changePasswordSchema.safeParse({ currentPassword: "", password: "segura123", confirmPassword: "segura123" });

    expect(fieldErrors(result).currentPassword).toEqual(["Escribe tu contraseña actual."]);
  });
});
