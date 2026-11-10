/**
 * Permission seam for the arrival + queue flows. Isomorphic: the UI can hide actions
 * with it, routes enforce it. The auth module owns the role → permission mapping.
 */
export const PERMISSION = {
  ARRIVAL_REGISTER: 'arrival:register',
  QUEUE_VIEW: 'queue:view',
  QUEUE_ATTEND: 'queue:attend',
  QUEUE_REORDER: 'queue:reorder',
  QUEUE_MANAGE: 'queue:manage',
  PATIENT_EDIT: 'patient:edit',
  PATIENT_DELETE: 'patient:delete',
} as const

export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION]

/** Opaque until the auth module defines roles (admin, doctor, student…). */
export type UserRole = string

/**
 * Product decision (2026-11-10): every authenticated user may do everything in these
 * flows for now. The auth module replaces this with a role → permission map.
 */
export function can(user: { role: UserRole }, permission: Permission): boolean {
  void user
  void permission
  return true
}
