import { View } from "@react-pdf/renderer";

import { patientReportCopy as copy } from "@/i18n/es/reports";

import { Fields, Muted, Note, PdfText, ReportDocument, Section, type ReportMeta } from "../pdf/components";
import { PDF_COLORS, PDF_FONT, PDF_SIZE } from "../pdf/theme";
import type { ConsultationView } from "../view/consultation-view";
import type { FieldsView } from "../view/fields-view";
import type { PatientView } from "../view/patient-view";
import { ConsultationBlock, FieldsBlock } from "./ConsultationBlock";

export type PatientRecordReport = {
  meta: ReportMeta;
  patient: PatientView;
  profile: FieldsView;
  /** `hidden`: the user can't read consultations (the PDF says so instead of the history). */
  history: { kind: "hidden" } | { kind: "ok"; consultations: ConsultationView[]; capped: boolean };
};

/** «Expediente del paciente»: patient, owner, «Datos adicionales» and, with consultations:read, the clinical history. */
export function PatientRecordPdf({ report }: { report: PatientRecordReport }) {
  const { patient, profile, history } = report;
  const title = `${patient.name} · ${copy.fileNumber} ${patient.fileNumber}`;
  return (
    <ReportDocument title={copy.title} subtitle={patient.name} metaLines={[`${copy.fileNumber} ${patient.fileNumber}`, patient.description]} runningTitle={`${copy.title} · ${title}`} meta={report.meta}>
      <Section title={copy.patient}>
        <Fields items={patient.facts} columns={3} />
      </Section>

      <Section title={copy.owner}>
        <Fields items={patient.owner} columns={3} />
      </Section>

      <Section title={copy.profile}>
        {profile.sections.length === 0 && profile.retired.length === 0 ? <Muted>{copy.profileEmpty}</Muted> : <FieldsBlock view={profile} columns={3} />}
      </Section>

      {history.kind === "hidden" ? (
        <Section title={copy.history}>
          <Note tone="info">{copy.historyHidden}</Note>
        </Section>
      ) : (
        <Section title={copy.history} meta={copy.historyCount(history.consultations.length)}>
          {history.capped ? <Note tone="warning">{copy.historyCapped(history.consultations.length)}</Note> : null}
          {history.consultations.length === 0 ? <Muted>{copy.historyEmpty}</Muted> : null}
          {history.consultations.map((consultation, index) => (
            <View key={consultation.id} style={{ marginTop: index === 0 ? 0 : 10 }}>
              <ConsultationHeading view={consultation} />
              <ConsultationBlock view={consultation} />
            </View>
          ))}
        </Section>
      )}
    </ReportDocument>
  );
}


/** A consultation's title bar in the history; never left alone at the bottom of a page. */
export function ConsultationHeading({ view }: { view: ConsultationView }) {
  return (
    <View
      minPresenceAhead={120}
      wrap={false}
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        backgroundColor: PDF_COLORS.accentSubtle,
        borderLeftWidth: 3,
        borderLeftColor: PDF_COLORS.accent,
        paddingVertical: 4,
        paddingHorizontal: 6,
        marginBottom: 6,
      }}
    >
      <PdfText style={{ fontFamily: PDF_FONT.bold, fontSize: PDF_SIZE.body + 1 }}>{view.heading}</PdfText>
      <PdfText style={{ fontFamily: PDF_FONT.bold, fontSize: PDF_SIZE.small }}>{view.statusLabel}</PdfText>
    </View>
  );
}
