/**
 * App routes. Use these constants for every redirect and link; never
 * hardcode path strings. URLs are in Spanish.
 */
export const ROUTES = {
  home: "/",
  login: "/iniciar-sesion",
  forbidden: "/sin-acceso",
  admin: {
    users: "/administracion/usuarios",
    newUser: "/administracion/usuarios/nuevo",
    user: (id: string) => `/administracion/usuarios/${id}`,
    auditLog: "/administracion/bitacora",
  },
  api: {
    auth: "/api/auth",
  },
} as const;

/** Paths reachable without a session (prefix match). */
export const PUBLIC_PATHS: readonly string[] = [ROUTES.login, ROUTES.api.auth];
