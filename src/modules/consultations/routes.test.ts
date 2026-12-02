import { describe, expect, it } from "vitest";
import { ROUTES } from "@/lib/routes";
import { CONSULTATION_ROUTES } from "./routes";

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

describe("CONSULTATION_ROUTES", () => {
  it("is ROUTES.clinical (single definition)", () => {
    expect(CONSULTATION_ROUTES).toBe(ROUTES.clinical);
  });

  it("keeps the existing catalog unchanged", () => {
    expect(ROUTES.home).toBe("/");
    expect(ROUTES.login).toBe("/iniciar-sesion");
    expect(ROUTES.forbidden).toBe("/sin-acceso");
    expect(ROUTES.admin.user("x")).toBe("/administracion/usuarios/x");
    expect(ROUTES.api.auth).toBe("/api/auth");
  });

  it("builds the four clinical paths", () => {
    expect(CONSULTATION_ROUTES.history(PATIENT)).toBe(`/consultas/paciente/${PATIENT}`);
    expect(CONSULTATION_ROUTES.newDraft(PATIENT)).toBe(`/consultas/paciente/${PATIENT}/nueva`);
    expect(CONSULTATION_ROUTES.detail(CONSULTATION)).toBe(`/consultas/${CONSULTATION}`);
    expect(CONSULTATION_ROUTES.edit(CONSULTATION)).toBe(`/consultas/${CONSULTATION}/editar`);
  });

  it("encodes ids so a value can't add path segments", () => {
    expect(CONSULTATION_ROUTES.detail("../administracion")).toBe("/consultas/..%2Fadministracion");
    expect(CONSULTATION_ROUTES.history("a/b?c")).toBe("/consultas/paciente/a%2Fb%3Fc");
  });

  it("never places clinical screens under /pacientes (patients module)", () => {
    for (const build of Object.values(CONSULTATION_ROUTES)) expect(build(PATIENT).startsWith("/consultas/")).toBe(true);
  });
});
