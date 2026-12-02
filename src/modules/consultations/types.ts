/**
 * Read models of the consultation module. Every query uses one of these
 * explicit selects, so no field reaches a caller by accident.
 *
 * Never selected: deletedAt (reads only return active rows), createdById /
 * updatedById and their relations (internal audit bookkeeping), and any user
 * field beyond id and name (no email, role, sessions or credentials).
 */
import type { Prisma } from "@/generated/prisma/client";

/** Basic, non-sensitive data of the responsible veterinarian. */
const veterinarianSelect = { id: true, name: true } satisfies Prisma.UserSelect;

/** Full consultation, for the detail view. */
export const consultationDetailSelect = {
  id: true,
  patientId: true,
  status: true,
  version: true,
  attendedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  chiefComplaint: true,
  subjective: true,
  objective: true,
  diagnosis: true,
  plan: true,
  reasons: true,
  vaccines: true,
  antiparasitic: true,
  followUpDate: true,
  weightKg: true,
  temperatureC: true,
  heartRateBpm: true,
  respiratoryRateRpm: true,
  capillaryRefillSec: true,
  mucousMembranes: true,
  dehydration: true,
  clinicalDataVersion: true,
  physicalExam: true,
  extraData: true,
  // Dynamic expediente: configurable fields, read with the form version they were captured with.
  fieldValues: true,
  formVersionId: true,
  visitId: true,
  visit: { select: { id: true, status: true, queueEntry: { select: { id: true, reasons: true, isEmergency: true, turnNumber: true, status: true, attendingById: true } } } },
  veterinarian: { select: veterinarianSelect },
} satisfies Prisma.ConsultationSelect;

export type ConsultationDetail = Prisma.ConsultationGetPayload<{ select: typeof consultationDetailSelect }>;

/**
 * Columns read for a history row. Only the two short clinical fields are
 * read, and they are cut to a preview before leaving the service; the rest of
 * the SOAP, vitals and JSON sections are never selected for the list.
 */
export const consultationSummarySourceSelect = {
  id: true,
  status: true,
  version: true,
  attendedAt: true,
  closedAt: true,
  chiefComplaint: true,
  diagnosis: true,
  veterinarian: { select: veterinarianSelect },
} satisfies Prisma.ConsultationSelect;

export type ConsultationSummarySource = Prisma.ConsultationGetPayload<{ select: typeof consultationSummarySourceSelect }>;

/** One row of a patient's history. */
export type ConsultationSummary = Omit<ConsultationSummarySource, "chiefComplaint" | "diagnosis"> & {
  /** First characters of the chief complaint (null when empty). */
  chiefComplaintPreview: string | null;
  /** First characters of the diagnosis (null when empty). */
  diagnosisPreview: string | null;
};

/** A page of history, newest first. `nextCursor` is null on the last page. */
export type ConsultationPage = { entries: ConsultationSummary[]; nextCursor: string | null };

/** Every field a draft update can change, to compare a request with what is stored. */
export const consultationEditableSelect = {
  attendedAt: true,
  chiefComplaint: true,
  subjective: true,
  objective: true,
  diagnosis: true,
  plan: true,
  reasons: true,
  vaccines: true,
  antiparasitic: true,
  followUpDate: true,
  weightKg: true,
  temperatureC: true,
  heartRateBpm: true,
  respiratoryRateRpm: true,
  capillaryRefillSec: true,
  mucousMembranes: true,
  dehydration: true,
  physicalExam: true,
  extraData: true,
  fieldValues: true,
  formVersionId: true,
} satisfies Prisma.ConsultationSelect;

export type ConsultationEditableFields = Prisma.ConsultationGetPayload<{ select: typeof consultationEditableSelect }>;

/** What the service needs to know about a patient before listing. */
export const patientStateSelect = { id: true, deletedAt: true } satisfies Prisma.PatientSelect;
export type PatientState = Prisma.PatientGetPayload<{ select: typeof patientStateSelect }>;
