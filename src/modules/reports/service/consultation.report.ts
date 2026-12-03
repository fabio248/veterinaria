import "server-only";

import { FormScope } from "@/generated/prisma/enums";
import { can } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { clinicToday } from "@/lib/time/clinic-date";
import { PATIENT_HEADER_PERMISSION } from "@/modules/consultations/constants";
import { ConsultationNotFoundError, ConsultationValidationError } from "@/modules/consultations/errors";
import { getConsultationById } from "@/modules/consultations/service/consultation.service";
import type { ConsultationReport } from "../documents/ConsultationPdf";
import { toConsultationView } from "../view/consultation-view";
import { toPatientView } from "../view/patient-view";
import { fileDay, reportMeta } from "./meta";
import { findReportPatient } from "./patient-record.report";
import { loadFieldsForRecords } from "./record-fields";

/**
 * «Imprimir consulta». The consultation service checks `consultations:read`; the patient block
 * needs `patients:read` too, as the detail screen's header. Null when the consultation doesn't
 * exist, was deactivated or the id is malformed (the detail screen can't tell them apart either).
 */
export async function buildConsultationReport(
  user: SessionUser,
  consultationId: string,
  now: Date = new Date(),
): Promise<{ report: ConsultationReport; fileNumber: string | null; day: string } | null> {
  let consultation;
  try {
    consultation = await getConsultationById(user, consultationId);
  } catch (error) {
    if (error instanceof ConsultationNotFoundError || error instanceof ConsultationValidationError) return null;
    throw error;
  }
  const [[fields], patient] = await Promise.all([
    loadFieldsForRecords(FormScope.CONSULTATION, [consultation]),
    can(user, PATIENT_HEADER_PERMISSION) ? findReportPatient(consultation.patientId, { includeDeleted: true }) : Promise.resolve(null),
  ]);
  return {
    report: {
      meta: reportMeta(user, now),
      patient: patient ? toPatientView(patient, clinicToday(now)) : null,
      consultation: toConsultationView(consultation, fields),
    },
    fileNumber: patient?.fileNumber ?? null,
    day: fileDay(consultation.attendedAt),
  };
}
