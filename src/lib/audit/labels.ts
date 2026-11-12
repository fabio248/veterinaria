import type { AuditAction } from "./types";

/** Spanish labels for the bitácora viewer. */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: "Creación",
  UPDATE: "Edición",
  DEACTIVATE: "Desactivación",
  REACTIVATE: "Reactivación",
  ROLE_CHANGE: "Cambio de rol",
  PASSWORD_RESET: "Restablecimiento de contraseña",
  LOGIN: "Inicio de sesión",
  LOGIN_FAILED: "Inicio de sesión fallido",
};

const ENTITY_LABELS: Record<string, string> = {
  User: "Usuario",
  Owner: "Propietario",
  Patient: "Paciente",
  Appointment: "Cita",
  MedicalRecord: "Expediente",
};

const FIELD_LABELS: Record<string, string> = {
  id: "ID",
  name: "Nombre",
  email: "Correo",
  emailVerified: "Correo verificado",
  image: "Imagen",
  active: "Activo",
  roleId: "Rol",
};

export function entityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType;
}

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}
