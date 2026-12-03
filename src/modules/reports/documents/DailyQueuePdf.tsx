import { View } from "@react-pdf/renderer";

import { dailyQueueReportCopy as copy } from "@/i18n/es/reports";

import { DataTable, Muted, ReportDocument, Section, SummaryBoxes, type ReportMeta, type TableCell } from "../pdf/components";

export type DailyQueueRow = {
  turn: string;
  arrived: string;
  patient: string;
  /** «Canino · N.º 2026-12» */
  patientLine: string;
  owner: string;
  ownerLine: string | null;
  reasons: string;
  emergency: boolean;
  attendedBy: string | null;
};

export type DailyQueueGroup = { title: string; rows: DailyQueueRow[] };

export type DailyQueueReport = {
  meta: ReportMeta;
  /** «jueves, 3 de diciembre de 2026» */
  day: string;
  summary: { label: string; value: string }[];
  groups: DailyQueueGroup[];
};

function rowCells(row: DailyQueueRow): TableCell[] {
  return [
    { text: row.turn, bold: true, lines: row.emergency ? [copy.emergency] : undefined, tone: row.emergency ? "alert" : undefined },
    row.arrived,
    { text: row.patient, bold: true, lines: [row.patientLine] },
    { text: row.owner, lines: row.ownerLine ? [row.ownerLine] : undefined },
    row.reasons,
    row.attendedBy ?? "—",
  ];
}

/** «Atenciones del día»: the queue's day, totals first, then one table per state. */
export function DailyQueuePdf({ report }: { report: DailyQueueReport }) {
  return (
    <ReportDocument title={copy.title} subtitle={report.day} runningTitle={`${copy.title} · ${report.day}`} meta={report.meta}>
      <SummaryBoxes items={report.summary} />
      {report.groups.map((group) => (
        <Section key={group.title} title={group.title} meta={String(group.rows.length)}>
          {group.rows.length === 0 ? (
            <Muted>{copy.empty}</Muted>
          ) : (
            <View>
              <DataTable
                columns={[
                  { header: copy.turn, width: 0.8 },
                  { header: copy.arrived, width: 0.9 },
                  { header: copy.patient, width: 2 },
                  { header: copy.owner, width: 1.8 },
                  { header: copy.reasons, width: 1.8 },
                  { header: copy.attendedBy, width: 1.4 },
                ]}
                rows={group.rows.map(rowCells)}
              />
            </View>
          )}
        </Section>
      ))}
    </ReportDocument>
  );
}
