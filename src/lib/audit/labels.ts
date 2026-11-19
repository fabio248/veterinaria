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
  Person: "Persona",
  Patient: "Paciente",
  QueueEntry: "Turno",
  Visit: "Consulta",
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
  // Arrival and queue
  firstNames: "Nombres",
  lastNames: "Apellidos",
  dui: "DUI",
  phone: "Teléfono",
  address: "Dirección",
  deletedAt: "Eliminado",
  deletedById: "Eliminado por",
  fileNumber: "N.º de expediente",
  species: "Especie",
  speciesOther: "Especie (otra)",
  sex: "Sexo",
  breed: "Raza",
  birthDate: "Fecha de nacimiento",
  birthDateEstimated: "Fecha estimada",
  weightKg: "Peso (kg)",
  ownerId: "Propietario",
  patientId: "Paciente",
  broughtById: "Lo trae",
  turnNumber: "Turno",
  sortKey: "Posición",
  isEmergency: "Emergencia",
  reasons: "Motivos",
  note: "Nota",
  status: "Estado",
  calledById: "Llamado por",
  startedById: "Atendido por",
  closedAt: "Cerrado",
  cancelReason: "Motivo de cancelación",
  queueEntryId: "Turno",
};

export function entityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType;
}

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}
