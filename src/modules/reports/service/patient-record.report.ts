import "server-only";

import { z } from "zod";

import { FormScope } from "@/generated/prisma/enums";
import { can } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";
import { clinicToday } from "@/lib/time/clinic-date";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { listPatientConsultationDetails } from "@/modules/consultations/service/consultation.service";
import type { PatientRecordReport } from "../documents/PatientRecordPdf";
import { toConsultationView } from "../view/consultation-view";
import { toPatientView, toProfileView } from "../view/patient-view";
import { reportMeta } from "./meta";
import { loadFieldsForRecords } from "./record-fields";

/** Consultations in one printed expediente. A technical cap (a page budget), not a clinical rule. */
export const PATIENT_REPORT_MAX_CONSULTATIONS = 300;

const patientReportSelect = {
  id: true,
  name: true,
  fileNumber: true,
  species: true,
  speciesOther: true,
  breed: true,
  sex: true,
  birthDate: true,
  birthDateEstimated: true,
  fieldValues: true,
  formVersionId: true,
  owner: { select: { firstNames: true, lastNames: true, phone: true } },
} as const;

/**
 * The patient a report prints, or null. Deleted patients are left out unless `includeDeleted`
 * (the expediente screen hides them; a consultation of a deleted patient stays readable).
 */
export async function findReportPatient(patientId: string, { includeDeleted = false }: { includeDeleted?: boolean } = {}) {
  if (!z.uuid().safeParse(patientId).success) return null;
  return prisma.patient.findFirst({ where: { id: patientId, ...(includeDeleted ? {} : { deletedAt: null }) }, select: patientReportSelect });
}

/**
 * «Expediente del paciente». The caller checked `patients:read` (the route); the clinical history
 * is added only with `consultations:read`, read through the consultation service (which checks it
 * again). Null when the patient doesn't exist or was deleted.
 */
export async function buildPatientRecordReport(user: SessionUser, patientId: string, now: Date = new Date()): Promise<PatientRecordReport | null> {
  const patient = await findReportPatient(patientId);
  if (!patient) return null;

  const [[profileFields], history] = await Promise.all([
    loadFieldsForRecords(FormScope.PATIENT, [patient]),
    can(user, CONSULTATION_PERMISSIONS.read)
      ? listPatientConsultationDetails(user, patient.id, { limit: PATIENT_REPORT_MAX_CONSULTATIONS })
      : Promise.resolve(null),
  ]);

  let historyView: PatientRecordReport["history"] = { kind: "hidden" };
  if (history) {
    const fields = await loadFieldsForRecords(FormScope.CONSULTATION, history.consultations);
    historyView = {
      kind: "ok",
      consultations: history.consultations.map((consultation, index) => toConsultationView(consultation, fields[index])),
      capped: history.capped,
    };
  }

  return {
    meta: reportMeta(user, now),
    patient: toPatientView(patient, clinicToday(now)),
    profile: toProfileView(profileFields),
    history: historyView,
  };
}
