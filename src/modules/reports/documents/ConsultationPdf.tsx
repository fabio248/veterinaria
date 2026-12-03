import { consultationReportCopy as copy, patientReportCopy } from "@/i18n/es/reports";

import { Fields, Note, ReportDocument, Section, Signatures, type ReportMeta } from "../pdf/components";
import type { ConsultationView } from "../view/consultation-view";
import type { PatientView } from "../view/patient-view";
import { ConsultationBlock } from "./ConsultationBlock";

export type ConsultationReport = {
  meta: ReportMeta;
  /** Null without patients:read (the detail screen shows the consultation without its header too). */
  patient: PatientView | null;
  consultation: ConsultationView;
};

/** «Imprimir consulta»: one consultation with its patient, ending in the vet's signature line. */
export function ConsultationPdf({ report }: { report: ConsultationReport }) {
  const { patient, consultation } = report;
  return (
    <ReportDocument
      title={copy.title}
      subtitle={patient ? patient.name : undefined}
      metaLines={[consultation.heading, ...(patient ? [`${patientReportCopy.fileNumber} ${patient.fileNumber}`] : [])]}
      runningTitle={patient ? `${copy.title} · ${patient.name} · ${consultation.heading}` : `${copy.title} · ${consultation.heading}`}
      meta={report.meta}
    >
      {patient ? (
        <Section title={patientReportCopy.patient}>
          <Fields items={[...patient.facts.slice(0, 5), ...patient.owner.map((item) => ({ ...item, label: `${patientReportCopy.owner} · ${item.label}` }))]} columns={4} />
        </Section>
      ) : (
        <Note tone="info">{copy.noPatient}</Note>
      )}
      <Section title={consultation.heading}>
        <ConsultationBlock view={consultation} />
      </Section>
      <Signatures labels={[copy.signature]} />
    </ReportDocument>
  );
}
