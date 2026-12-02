/**
 * Paths of the clinical screens. Defined once in ROUTES.clinical
 * (src/lib/routes.ts); this alias only keeps the module's imports short.
 *
 * App Router layout:
 *   src/app/(app)/consultas/
 *     paciente/[patientId]/page.tsx         history of a patient
 *     paciente/[patientId]/nueva/page.tsx   new draft for that patient
 *     [consultationId]/page.tsx             read-only detail
 *     [consultationId]/editar/page.tsx      edit / close a DRAFT (a CLOSED one redirects to detail)
 */
import { ROUTES } from "@/lib/routes";

export const CONSULTATION_ROUTES = ROUTES.clinical;
