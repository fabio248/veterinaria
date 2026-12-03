import { View } from "@react-pdf/renderer";

import { consultationReportCopy as copy, patientReportCopy } from "@/i18n/es/reports";

import { Blocks, DataTable, Fields, Muted, Note, SubHeading } from "../pdf/components";
import type { ConsultationView } from "../view/consultation-view";
import type { FieldsView } from "../view/fields-view";

/** Configurable answers: one heading per form section, retired fields last. */
export function FieldsBlock({ view, columns = 2 }: { view: FieldsView; columns?: number }) {
  return (
    <View>
      {view.sections.map((section) => (
        <View key={section.title} style={{ marginBottom: 4 }}>
          <Fields heading={section.title} items={section.items} columns={columns} />
        </View>
      ))}
      {view.retired.length > 0 ? (
        <View style={{ marginTop: 4 }}>
          <View wrap={false}>
            <SubHeading>{patientReportCopy.retired}</SubHeading>
            <Muted>{patientReportCopy.retiredNote}</Muted>
          </View>
          <Fields items={view.retired} columns={columns} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One consultation, block by block as the detail screen shows it. «Anormal» findings are bold red
 * with the word «Anormal», never color alone.
 */
export function ConsultationBlock({ view }: { view: ConsultationView }) {
  return (
    <View>
      <Fields items={view.facts} columns={3} />
      <View style={{ marginTop: 6 }}>
        <Note tone="info">{view.closed ? copy.closedNote : copy.draftNote}</Note>
      </View>

      <Fields heading={copy.vitals} items={view.vitals} columns={4} />

      {view.preventive ? (
        <View style={{ marginTop: 4 }}>
          <Fields heading={copy.preventive} items={view.preventive} columns={3} />
        </View>
      ) : null}

      <View style={{ marginTop: 4 }}>
        <Blocks heading={copy.soap} items={view.soap} />
      </View>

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
        <View style={{ marginTop: 4 }}>
          <SubHeading>{copy.fields}</SubHeading>
          <FieldsBlock view={view.fields} />
        </View>
      ) : null}

      {view.legacy ? (
        <View style={{ marginTop: 4 }}>
          <Blocks heading={copy.legacy} items={view.legacy} />
        </View>
      ) : null}
    </View>
  );
}
