import { View } from "@react-pdf/renderer";

import { auditReportCopy as copy } from "@/i18n/es/reports";
import type { FormattedChange } from "@/lib/audit/changes-format";

import { DataTable, Fields, Muted, Note, PdfText, ReportDocument, Section, type FieldItem, type ReportMeta } from "../pdf/components";
import { PDF_COLORS, PDF_FONT, PDF_SIZE } from "../pdf/theme";

export type AuditReportRow = {
  id: string;
  /** es-SV, El Salvador time, as the screen shows it. */
  when: string;
  /** Null for system actions and failed logins («Sistema / sin sesión»). */
  actor: string | null;
  action: string;
  /** «Paciente · Max 1a2b3c4d», or the type and the full id when the record has no label. */
  record: string;
  changes: FormattedChange[];
  ip: string | null;
};

export type AuditLogReport = {
  meta: ReportMeta;
  /** Only the filters in use, already in words. */
  filters: FieldItem[];
  sort: string;
  rows: AuditReportRow[];
  /** More rows matched than the report holds. */
  capped: boolean;
};

/** A row with more changes than this may split across pages; shorter ones never do. */
const MAX_UNBROKEN_CHANGES = 25;

const changeCell = { paddingHorizontal: 3, fontSize: PDF_SIZE.small } as const;

/** A row's from → to, worded by the same function as the screen (same redactions). */
function Changes({ row }: { row: AuditReportRow }) {
  return (
    <View style={{ marginLeft: "19.5%", marginTop: 3, marginBottom: 2 }}>
      {row.changes.length === 0 ? (
        <PdfText style={[changeCell, { color: PDF_COLORS.muted }]}>{copy.noChanges}</PdfText>
      ) : (
        <View style={{ borderTopWidth: 0.25, borderTopColor: PDF_COLORS.rule }}>
          <View style={{ flexDirection: "row", backgroundColor: PDF_COLORS.band, paddingVertical: 2 }} wrap={false}>
            <PdfText style={[changeCell, { flex: 1.3, fontFamily: PDF_FONT.bold }]}>{copy.field}</PdfText>
            <PdfText style={[changeCell, { flex: 2, fontFamily: PDF_FONT.bold }]}>{copy.before}</PdfText>
            <PdfText style={[changeCell, { flex: 2, fontFamily: PDF_FONT.bold }]}>{copy.after}</PdfText>
          </View>
          {row.changes.map((change) => (
            <View key={change.field} style={{ flexDirection: "row", paddingVertical: 1.5, borderBottomWidth: 0.25, borderBottomColor: PDF_COLORS.rule }} wrap={false}>
              <PdfText style={[changeCell, { flex: 1.3 }]}>{change.label}</PdfText>
              <PdfText style={[changeCell, { flex: 2 }]}>{change.before}</PdfText>
              <PdfText style={[changeCell, { flex: 2 }]}>{change.after}</PdfText>
            </View>
          ))}
        </View>
      )}
      {row.ip ? <PdfText style={[changeCell, { color: PDF_COLORS.muted, marginTop: 1 }]}>{copy.ip(row.ip)}</PdfText> : null}
    </View>
  );
}

/** «Bitácora»: the filtered view of the screen, every page of it (up to the cap). */
export function AuditLogPdf({ report }: { report: AuditLogReport }) {
  const { rows } = report;
  return (
    <ReportDocument title={copy.title} subtitle={copy.subtitle} metaLines={[copy.count(rows.length)]} runningTitle={copy.title} meta={report.meta} orientation="landscape">
      <Section title={copy.filters}>
        {report.filters.length > 0 ? <Fields items={[...report.filters, { label: copy.sort, value: report.sort }]} columns={4} /> : <Fields items={[{ label: copy.filters, value: copy.noFilters }, { label: copy.sort, value: report.sort }]} columns={3} />}
      </Section>
      {report.capped ? <Note tone="warning">{copy.capped(rows.length)}</Note> : null}
      {rows.length === 0 ? (
        <Muted>{copy.empty}</Muted>
      ) : (
        <DataTable
          rowMayBreak={(index) => rows[index].changes.length > MAX_UNBROKEN_CHANGES}
          columns={[
            { header: copy.when, width: 1.4 },
            { header: copy.actor, width: 1.4 },
            { header: copy.action, width: 1.4 },
            { header: copy.record, width: 3 },
          ]}
          rows={rows.map((row) => [row.when, row.actor ?? { text: copy.system, muted: true }, { text: row.action, bold: true }, row.record])}
          renderAfterRow={(index) => <Changes row={rows[index]} />}
        />
      )}
    </ReportDocument>
  );
}
