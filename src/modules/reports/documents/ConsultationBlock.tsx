import { View } from "@react-pdf/renderer";

import { consultationReportCopy as copy, patientReportCopy } from "@/i18n/es/reports";

import { Blocks, DataTable, Fields, Muted, SubHeading } from "../pdf/components";
import type { ConsultationView } from "../view/consultation-view";
import type { FieldsView } from "../view/fields-view";

/**
 * Configurable answers: one heading per form section, retired fields last. A fragment, and no
 * margin-only wrappers: see the pagination rule above `Fields`.
 */
export function FieldsBlock({ view, columns = 2 }: { view: FieldsView; columns?: number }) {
  return (
    <>
      {view.sections.map((section) => (
        <Fields key={section.title} heading={section.title} items={section.items} columns={columns} style={{ marginBottom: 4 }} />
      ))}
      {view.retired.length > 0 ? (
        <>
          <View wrap={false} style={{ marginTop: 4 }}>
            <SubHeading>{patientReportCopy.retired}</SubHeading>
            <Muted>{patientReportCopy.retiredNote}</Muted>
          </View>
          <Fields items={view.retired} columns={columns} />
        </>
      ) : null}
    </>
  );
}

/**
 * One consultation, block by block as the detail screen shows it. «Anormal» findings are bold red
 * with the word «Anormal», never color alone. A fragment of page-level blocks (see the pagination
 * rule above `Fields`). The state is in the heading and «Estado»: no screen banners on paper.
 */
export function ConsultationBlock({ view }: { view: ConsultationView }) {
  return (
    <>
      <Fields items={view.facts} columns={3} style={{ marginBottom: 8 }} />
      <Fields heading={copy.vitals} items={view.vitals} columns={4} />
      {view.preventive ? <Fields heading={copy.preventive} items={view.preventive} columns={3} style={{ marginTop: 4 }} /> : null}
      <Blocks heading={copy.soap} items={view.soap} style={{ marginTop: 4 }} />

      {view.exam.entries.length === 0 ? (
        <View wrap={false}>
          <SubHeading>{copy.exam}</SubHeading>
          <Muted>{copy.examEmpty}</Muted>
        </View>
      ) : (
        <View style={{ marginBottom: 4 }}>
          <SubHeading>{view.exam.meta ? `${copy.exam} · ${view.exam.meta}` : copy.exam}</SubHeading>
          <DataTable
            columns={[
              { header: "Sistema", width: 2 },
              { header: copy.status, width: 1.2 },
              { header: "Observaciones", width: 4 },
            ]}
            rows={view.exam.entries.map((entry) => [
              entry.label,
              entry.abnormal ? { text: `! ${entry.status}`, tone: "alert" as const } : entry.status,
              entry.notes ?? "",
            ])}
          />
          {view.exam.unrecorded ? <Muted>{view.exam.unrecorded}</Muted> : null}
        </View>
      )}

      {view.fields ? (
        <>
          <SubHeading>{copy.fields}</SubHeading>
          <FieldsBlock view={view.fields} />
        </>
      ) : null}

      {view.legacy ? <Blocks heading={copy.legacy} items={view.legacy} style={{ marginTop: 4 }} /> : null}
    </>
  );
}
