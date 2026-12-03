import { DEHYDRATION_LABEL, MUCOUS_MEMBRANE_LABEL, VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { consultationReportCopy as copy } from "@/i18n/es/reports";
import { PHYSICAL_EXAM_STATUS } from "@/modules/consultations/constants";
import type { ConsultationDetail } from "@/modules/consultations/types";
import { FOLLOW_UP_LABEL, PHYSICAL_EXAM_SYSTEMS, PREVENTIVE_FIELDS, SOAP_FIELDS, VITAL_SIGN_FIELDS } from "@/modules/consultations/ui/clinical-catalog";
import { CONSULTATION_STATUS_LABELS, formatDateTime, formatMeasurement } from "@/modules/consultations/ui/format";
import { physicalExamView, unrecordedCatalogSystems } from "@/modules/consultations/ui/physical-exam-view";
import type { FieldItem } from "../pdf/components";
import { isEmptyFieldsView, toFieldsView, type FieldsSource, type FieldsView } from "./fields-view";

/** The subset of a consultation the report prints (the detail screen's read model). */
export type ConsultationSource = Pick<
  ConsultationDetail,
  | "id"
  | "status"
  | "attendedAt"
  | "closedAt"
  | "reasons"
  | "veterinarian"
  | "chiefComplaint"
  | "subjective"
  | "objective"
  | "diagnosis"
  | "plan"
  | "vaccines"
  | "antiparasitic"
  | "followUpDate"
  | "weightKg"
  | "temperatureC"
  | "heartRateBpm"
  | "respiratoryRateRpm"
  | "capillaryRefillSec"
  | "mucousMembranes"
  | "dehydration"
  | "physicalExam"
  | "extraData"
>;

export type ExamEntryView = { label: string; status: string; abnormal: boolean; notes: string | null };

/** One consultation as the detail screen shows it, as text. */
export type ConsultationView = {
  id: string;
  /** «Consulta del 15 nov 2026, 9:00 a. m.» */
  heading: string;
  closed: boolean;
  statusLabel: string;
  facts: FieldItem[];
  vitals: FieldItem[];
  /** Null when nothing was recorded (the screen hides the card). */
  preventive: FieldItem[] | null;
  soap: FieldItem[];
  exam: { entries: ExamEntryView[]; meta: string | null; unrecorded: string | null };
  /** Null when the consultation has no configurable answers. */
  fields: FieldsView | null;
  /** Values of the deprecated `extraData`, never dropped. */
  legacy: FieldItem[] | null;
};

const dateOnly = new Intl.DateTimeFormat("es-SV", { dateStyle: "long", timeZone: "UTC" });

function text(value: string | null): string | null {
  return value && value.trim() !== "" ? value : null;
}

/** Same blocks, labels and units as ConsultationDetailView. Pure. */
export function toConsultationView(consultation: ConsultationSource, fields: FieldsSource | null): ConsultationView {
  const attended = formatDateTime(consultation.attendedAt);
  const closed = consultation.status === "CLOSED";

  const { vaccines, antiparasitic, followUpDate } = consultation;
  const preventive =
    vaccines || antiparasitic || followUpDate
      ? [
          { label: PREVENTIVE_FIELDS.vaccines.label, value: text(vaccines) },
          { label: PREVENTIVE_FIELDS.antiparasitic.label, value: text(antiparasitic) },
          { label: FOLLOW_UP_LABEL, value: followUpDate ? dateOnly.format(followUpDate) : null },
        ]
      : null;

  const entries = physicalExamView(consultation.physicalExam);
  const unrecorded = unrecordedCatalogSystems(consultation.physicalExam);
  const recorded = PHYSICAL_EXAM_SYSTEMS.length - unrecorded.length;

  const fieldsView = fields ? toFieldsView(fields, { answeredOnly: true }) : null;
  const extra = consultation.extraData;
  const legacy =
    extra !== null && typeof extra === "object" && !Array.isArray(extra) && Object.keys(extra).length > 0
      ? Object.entries(extra as Record<string, unknown>).map(([key, value]) => ({ label: key, value: typeof value === "string" ? value : JSON.stringify(value) }))
      : null;

  return {
    id: consultation.id,
    heading: copy.heading(attended),
    closed,
    statusLabel: CONSULTATION_STATUS_LABELS[consultation.status],
    facts: [
      { label: copy.status, value: CONSULTATION_STATUS_LABELS[consultation.status] },
      { label: copy.attendedAt, value: attended },
      ...(consultation.closedAt ? [{ label: copy.closedAt, value: formatDateTime(consultation.closedAt) }] : []),
      { label: copy.veterinarian, value: consultation.veterinarian.name },
      { label: copy.reasons, value: consultation.reasons.length > 0 ? consultation.reasons.map((reason) => VISIT_REASON_LABEL[reason]).join(", ") : null },
    ],
    vitals: [
      ...VITAL_SIGN_FIELDS.map(({ key, label, unit }) => {
        const value = consultation[key];
        return { label, value: value === null ? null : `${formatMeasurement(value)} ${unit}` };
      }),
      { label: copy.mucousMembranes, value: consultation.mucousMembranes ? MUCOUS_MEMBRANE_LABEL[consultation.mucousMembranes] : null },
      { label: copy.dehydration, value: consultation.dehydration ? DEHYDRATION_LABEL[consultation.dehydration] : null },
    ],
    preventive,
    soap: SOAP_FIELDS.map(({ key, label }) => ({ label, value: text(consultation[key]) })),
    exam: {
      entries: entries.map((entry) => ({
        label: entry.additional ? `${entry.label} ${copy.examAdditional}` : entry.label,
        status: entry.statusLabel,
        abnormal: entry.status === PHYSICAL_EXAM_STATUS.ABNORMAL,
        notes: entry.notes,
      })),
      meta: entries.length > 0 ? copy.examCount(recorded, PHYSICAL_EXAM_SYSTEMS.length) : null,
      unrecorded: entries.length > 0 && unrecorded.length > 0 ? copy.examUnrecorded(unrecorded.join(", ")) : null,
    },
    fields: fieldsView && !isEmptyFieldsView(fieldsView) ? fieldsView : null,
    legacy,
  };
}
