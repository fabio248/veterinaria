import type { PermissionKey, RoleDefinition, RoleKey } from "./types";

/**
 * Permission catalog: the single source of truth for what can be checked.
 * Keys are stable identifiers; values are short Spanish descriptions shown in
 * the admin UI. `prisma/seed.ts` syncs this catalog into the database.
 *
 * Guards check these permissions, never role keys.
 */
export const PERMISSIONS = {
  "users:read": "Ver la lista de usuarios",
  "users:manage": "Crear, editar, desactivar usuarios y cambiar roles",
  "audit:read": "Ver la bitácora de cambios",
  "patients:read": "Ver pacientes y sus expedientes",
  "patients:write": "Registrar y editar pacientes",
  "queue:manage": "Gestionar la cola de espera",
  "queue:supervise": "Devolver a la cola consultas iniciadas por otra persona",
  "consultations:read": "Ver consultas e historial clínico",
  "consultations:write": "Crear y editar consultas",
  "forms:manage": "Diseñar los formularios del expediente (agregar, retirar y ordenar campos; publicar)",
} as const;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export const ROLE_KEYS = ["admin", "medico_veterinario"] as const;

const ADMIN_ONLY_PERMISSIONS: readonly PermissionKey[] = [
  "users:read",
  "users:manage",
  "audit:read",
  "queue:supervise",
  "forms:manage",
];

/**
 * Default roles and the permissions each one gets when seeded.
 * Adding a role later means adding an entry here (and to ROLE_KEYS),
 * with no changes to guards.
 *
 * `consultations:read` gives access to full clinical records (SOAP notes,
 * diagnosis, plan). Non-clinical roles (e.g. recepción) must not get it:
 * list their permissions explicitly instead of deriving them from
 * PERMISSION_KEYS. `patients:read` alone never authorizes clinical reads.
 */
export const ROLE_DEFAULTS: Record<RoleKey, RoleDefinition> = {
  admin: {
    name: "Administración",
    description: "Acceso completo, incluida la gestión de usuarios y la bitácora",
    permissions: PERMISSION_KEYS,
  },
  medico_veterinario: {
    name: "Médico veterinario",
    description: "Atención de pacientes, cola de espera y consultas",
    permissions: PERMISSION_KEYS.filter(
      (key) => !ADMIN_ONLY_PERMISSIONS.includes(key),
    ),
  },
};
