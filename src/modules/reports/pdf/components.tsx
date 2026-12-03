/**
 * Building blocks of every PDF report (@react-pdf/renderer), after planilla-sv's layout: clinic and
 * report title in the header, uppercase section labels, tables with a grey header row, summary
 * boxes, signature lines, and a footer with who generated it and «Página X de Y» on every page.
 * Server-only in practice (rendered by the report routes), but free of server imports so tests can
 * render it. Every string goes through `pdfText` (see ./text).
 */
import { Document, Font, Page, StyleSheet, Text, View, type TextProps, type ViewProps } from "@react-pdf/renderer";
import type { ReactNode } from "react";

import { reportCommonCopy as common } from "@/i18n/es/reports";
import { shellCopy } from "@/i18n/es/shell";

import { pdfText } from "./text";
import { PDF_COLORS as C, PDF_FONT as F, PDF_PAGE, PDF_SIZE as S } from "./theme";

// Spanish words must not be cut with English hyphenation rules: wrap at spaces only.
Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: {
    paddingTop: PDF_PAGE.padding.top,
    paddingHorizontal: PDF_PAGE.padding.horizontal,
    paddingBottom: PDF_PAGE.padding.bottom,
    fontFamily: F.regular,
    fontSize: S.body,
    color: C.text,
    lineHeight: 1.35,
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandMark: { width: 10, height: 10, borderRadius: 2, backgroundColor: C.brand },
  clinic: { fontFamily: F.bold, fontSize: S.heading },
  clinicSub: { color: C.muted, fontSize: S.small, marginTop: 2 },
  meta: { alignItems: "flex-end", maxWidth: "60%" },
  title: { fontFamily: F.bold, fontSize: S.title, textAlign: "right" },
  subtitle: { fontSize: S.body + 1, textAlign: "right", marginTop: 4, marginBottom: 2 },
  metaLine: { color: C.muted, fontSize: S.small, textAlign: "right", marginTop: 1 },
  divider: { borderBottomWidth: 1, borderBottomColor: C.ruleStrong, marginTop: 10, marginBottom: 12 },
  runningHeader: {
    position: "absolute",
    top: 16,
    left: PDF_PAGE.padding.horizontal,
    right: PDF_PAGE.padding.horizontal,
    fontSize: S.small,
    color: C.muted,
  },
  footerRule: {
    position: "absolute",
    left: PDF_PAGE.padding.horizontal,
    right: PDF_PAGE.padding.horizontal,
    borderTopWidth: 0.5,
    borderTopColor: C.rule,
  },
  footerLeft: {
    position: "absolute",
    left: PDF_PAGE.padding.horizontal,
    right: 160,
    fontSize: S.small,
    color: C.muted,
  },
  footerRight: {
    position: "absolute",
    left: PDF_PAGE.padding.horizontal,
    right: PDF_PAGE.padding.horizontal,
    textAlign: "right",
    fontSize: S.small,
    color: C.muted,
  },
  section: { marginBottom: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 5 },
  sectionAccent: { width: 3, height: 10, backgroundColor: C.accent },
  sectionTitle: { fontFamily: F.bold, fontSize: S.heading - 1 },
  sectionMeta: { color: C.muted, fontSize: S.small, marginLeft: "auto" },
  label: { fontFamily: F.bold, fontSize: S.label, color: C.muted, textTransform: "uppercase", marginBottom: 1 },
  fields: { flexDirection: "row", flexWrap: "wrap", rowGap: 6 },
  field: { paddingRight: 10 },
  value: { fontSize: S.body },
  muted: { color: C.muted },
  block: { marginBottom: 6 },
  subHeading: { fontFamily: F.bold, fontSize: S.label, color: C.muted, textTransform: "uppercase", marginTop: 4, marginBottom: 3 },
  blockValue: { fontSize: S.body, lineHeight: 1.35 },
  // Runs inside a block's Text: smaller bold uppercase lines above the value.
  blockLabelRun: { fontFamily: F.bold, fontSize: S.label, color: C.muted },
  // A taller line under the section heading: the same gap as a SubHeading before its first label.
  blockHeadingRun: { fontFamily: F.bold, fontSize: S.label, color: C.muted, letterSpacing: 0.2, lineHeight: 2.3 },
  table: { borderTopWidth: 0.5, borderTopColor: C.ruleStrong },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: C.band,
    borderBottomWidth: 0.5,
    borderBottomColor: C.ruleStrong,
    paddingVertical: 3,
    fontFamily: F.bold,
    fontSize: S.small,
  },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.25, borderBottomColor: C.rule, paddingVertical: 3 },
  cell: { paddingHorizontal: 3 },
  note: { padding: 6, borderLeftWidth: 2, marginBottom: 8, fontSize: S.small + 0.5 },
  summary: { flexDirection: "row", gap: 6, marginBottom: 12 },
  summaryBox: { flex: 1, padding: 6, backgroundColor: C.band, borderRadius: 2 },
  summaryValue: { fontFamily: F.bold, fontSize: S.title - 1, marginTop: 2 },
  signatures: { flexDirection: "row", gap: 40, marginTop: 40 },
  signature: { flex: 1, alignItems: "center" },
  signatureLine: { borderTopWidth: 0.75, borderTopColor: C.muted, width: "90%", marginBottom: 3 },
});

const NOTE_TONES = {
  info: { borderLeftColor: C.accent, backgroundColor: C.accentSubtle },
  warning: { borderLeftColor: C.warning, backgroundColor: C.warningSubtle },
  alert: { borderLeftColor: C.alert, backgroundColor: C.alertSubtle },
} as const;

/** Text that only ever holds characters the font can draw. */
export function PdfText({
  children,
  style,
  fixed,
  minPresenceAhead,
}: {
  children: string | number | null | undefined;
  style?: TextProps["style"];
  fixed?: boolean;
  minPresenceAhead?: number;
}) {
  return (
    <Text style={style} fixed={fixed} minPresenceAhead={minPresenceAhead}>
      {pdfText(children === null || children === undefined ? "" : String(children))}
    </Text>
  );
}

export type ReportMeta = {
  /** Already formatted (es-SV, America/El_Salvador). */
  generatedAt: string;
  generatedBy: string;
};

export type ReportDocumentProps = {
  /** Document title (PDF properties) and the big title in the header. */
  title: string;
  /** Who or what the report is about, under the title (e.g. the patient). */
  subtitle?: string;
  /** Short extra lines under the subtitle (N.º de expediente, day…). */
  metaLines?: string[];
  /** Shown at the top of pages 2+, so a loose page still says what it belongs to. */
  runningTitle: string;
  meta: ReportMeta;
  orientation?: "portrait" | "landscape";
  children: ReactNode;
};

/** One report: the header on the first page, a running title and the footer on every page. */
export function ReportDocument({ title, subtitle, metaLines = [], runningTitle, meta, orientation = "portrait", children }: ReportDocumentProps) {
  const generated = common.generated(meta.generatedAt, meta.generatedBy);
  const footerTop = PDF_PAGE.height[orientation] - PDF_PAGE.footerFromBottom;
  return (
    <Document title={pdfText(subtitle ? `${title} · ${subtitle}` : title)} author={pdfText(shellCopy.appName)} creator={pdfText(shellCopy.appName)} producer={pdfText(shellCopy.appName)} language="es-SV">
      <Page size={PDF_PAGE.size} orientation={orientation} style={styles.page}>
        <Text
          fixed
          style={styles.runningHeader}
          render={({ pageNumber }) => (pageNumber > 1 ? pdfText(`${shellCopy.appName} · ${runningTitle}`) : "")}
        />
        <View style={styles.header}>
          <View>
            <View style={styles.brandRow}>
              <View style={styles.brandMark} />
              <PdfText style={styles.clinic}>{shellCopy.appName}</PdfText>
            </View>
            <PdfText style={styles.clinicSub}>{common.confidential}</PdfText>
          </View>
          <View style={styles.meta}>
            <PdfText style={styles.title}>{title}</PdfText>
            {subtitle ? <PdfText style={styles.subtitle}>{subtitle}</PdfText> : null}
            {metaLines.map((line) => (
              <PdfText key={line} style={styles.metaLine}>
                {line}
              </PdfText>
            ))}
            <PdfText style={styles.metaLine}>{generated}</PdfText>
          </View>
        </View>
        <View style={styles.divider} />
        {children}
        {/*
          Separate fixed nodes placed with `top`: react-pdf drops a `render` Text nested in a fixed
          View, and measures `bottom` against the whole unpaginated content.
        */}
        <View fixed style={[styles.footerRule, { top: footerTop - 6 }]} />
        <PdfText fixed style={[styles.footerLeft, { top: footerTop }]}>{`${shellCopy.appName} · ${generated}`}</PdfText>
        <Text fixed style={[styles.footerRight, { top: footerTop }]} render={({ pageNumber, totalPages }) => pdfText(common.page(pageNumber, totalPages))} />
      </Page>
    </Document>
  );
}

/** A titled part of a report. Its title never sits alone at the bottom of a page. */
export function Section({ title, meta, children, breakBefore = false }: { title: string; meta?: string; children: ReactNode; breakBefore?: boolean }) {
  return (
    <View style={styles.section} break={breakBefore}>
      <View style={styles.sectionTitleRow} minPresenceAhead={48} wrap={false}>
        <View style={styles.sectionAccent} />
        <PdfText style={styles.sectionTitle}>{title}</PdfText>
        {meta ? <PdfText style={styles.sectionMeta}>{meta}</PdfText> : null}
      </View>
      {children}
    </View>
  );
}

/**
 * A small uppercase heading inside a section (a form section, a block of the consultation). Before
 * `Fields` or `Blocks`, pass it as their `heading` instead: they draw it inside their first
 * unbreakable row, so it never ends a page alone (`minPresenceAhead` doesn't hold it to a row that
 * can't split).
 */
export function SubHeading({ children }: { children: string }) {
  return (
    <PdfText style={styles.subHeading} minPresenceAhead={60}>
      {children}
    </PdfText>
  );
}

export type FieldItem = { label: string; value: string | null; tone?: "alert" | "warning" };

function FieldCell({ item, width, empty }: { item: FieldItem; width: string; empty: string }) {
  return (
    <View style={[styles.field, { width }]} wrap={false}>
      <PdfText style={styles.label}>{item.label}</PdfText>
      <PdfText style={[styles.value, item.value === null ? styles.muted : {}, item.tone ? { color: item.tone === "alert" ? C.alert : C.warning, fontFamily: F.bold } : {}]}>
        {item.value ?? empty}
      </PdfText>
    </View>
  );
}

/**
 * The pagination rule every container here follows: react-pdf 4 can't split a breakable View whose
 * FIRST child is itself a breakable View. When that child doesn't fit, it keeps both on the page,
 * squeezed onto themselves (text over text) or drawn past its edge (text lost). So a breakable View
 * always starts with an unbreakable child or a Text, wrappers that only add a margin don't exist
 * (pass `style`), and composite blocks return fragments. Covered by the page-break tests in
 * documents.test.ts.
 */
type BoxStyle = ViewProps["style"];

/**
 * Short label/value pairs in a grid (`columns` per row). Empty values read «Sin registrar». A
 * `heading` is kept on the same page as the first row.
 */
export function Fields({
  items,
  columns = 3,
  empty = common.notRecorded,
  heading,
  style,
}: {
  items: FieldItem[];
  columns?: number;
  empty?: string;
  heading?: string;
  style?: BoxStyle;
}) {
  const width = `${100 / columns}%`;
  const cells = (list: FieldItem[]) => list.map((item, index) => <FieldCell key={`${item.label}-${index}`} item={item} width={width} empty={empty} />);
  // Without a heading the grid is the container itself: it starts with unbreakable cells.
  if (!heading) return <View style={[styles.fields, ...asArray(style)]}>{cells(items)}</View>;
  const rest = items.slice(columns);
  return (
    <View style={style}>
      <View wrap={false}>
        <PdfText style={styles.subHeading}>{heading}</PdfText>
        <View style={styles.fields}>{cells(items.slice(0, columns))}</View>
      </View>
      {rest.length > 0 ? <View style={[styles.fields, { marginTop: 6 }]}>{cells(rest)}</View> : null}
    </View>
  );
}

function asArray(style: BoxStyle) {
  return style === undefined ? [] : Array.isArray(style) ? style : [style];
}

/** About a third of a page: a value this long may split across pages. */
function isLongBlock(value: string | null) {
  return value !== null && (value.length > 900 || value.split("\n").length > 12);
}

/**
 * Long label/value pairs, one per block (SOAP notes, long answers). A short block never splits; a
 * long one flows across pages. Each block is ONE Text with styled runs (heading, label, value), so
 * its lines can't be drawn over each other and `orphans` keeps the label with the value's first
 * line. (`minPresenceAhead` on a label made react-pdf stack the labels over the values at a page
 * break and drop a block: never use it here.) A `heading` goes into the first block.
 */
export function Blocks({ items, empty = common.notRecorded, heading, style }: { items: FieldItem[]; empty?: string; heading?: string; style?: BoxStyle }) {
  return (
    <View style={style}>
      {items.map((item, index) => {
        const leading = [heading && index === 0 ? heading : null, item.label].filter((line): line is string => line !== null);
        return (
          <View key={`${item.label}-${index}`} style={styles.block} wrap={isLongBlock(item.value)}>
            <Text orphans={leading.length + 1} widows={2} style={styles.blockValue}>
              {leading.map((line, lineIndex) => (
                <Text key={lineIndex} style={lineIndex === 0 && leading.length === 2 ? styles.blockHeadingRun : styles.blockLabelRun}>
                  {`${pdfText(line.toLocaleUpperCase("es"))}\n`}
                </Text>
              ))}
              <Text style={item.value === null ? styles.muted : {}}>{pdfText(item.value ?? empty)}</Text>
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export type TableColumn = { header: string; /** flex weight */ width: number; align?: "left" | "right" | "center" };
export type TableCell = string | { text: string; bold?: boolean; muted?: boolean; tone?: "alert" | "warning"; lines?: string[] };

function Cell({ cell, column }: { cell: TableCell; column: TableColumn }) {
  const value = typeof cell === "string" ? { text: cell } : cell;
  return (
    <View style={[styles.cell, { flex: column.width }]}>
      <PdfText
        style={[
          { textAlign: column.align ?? "left" },
          value.bold ? { fontFamily: F.bold } : {},
          value.muted ? styles.muted : {},
          value.tone ? { color: value.tone === "alert" ? C.alert : C.warning, fontFamily: F.bold } : {},
        ]}
      >
        {value.text}
      </PdfText>
      {value.lines?.map((line, index) => (
        <PdfText key={index} style={[styles.muted, { fontSize: S.small }]}>
          {line}
        </PdfText>
      ))}
    </View>
  );
}

/**
 * A table whose header row repeats on every page it spans. A row is never split across pages,
 * unless `rowMayBreak` says it may (rows that can be taller than a page).
 */
export function DataTable({
  columns,
  rows,
  rowMayBreak,
  renderAfterRow,
}: {
  columns: TableColumn[];
  rows: TableCell[][];
  /** Rows that may be taller than a page (e.g. a bitácora row with many changes) may split. */
  rowMayBreak?: (index: number) => boolean;
  /** Extra content under a row (e.g. the from → to of a bitácora row), kept with it when it fits. */
  renderAfterRow?: (index: number) => ReactNode;
}) {
  return (
    <View style={styles.table}>
      <View style={styles.tableHeader} fixed>
        {columns.map((column) => (
          <PdfText key={column.header} style={[styles.cell, { flex: column.width, textAlign: column.align ?? "left" }]}>
            {column.header}
          </PdfText>
        ))}
      </View>
      {rows.map((row, index) => (
        <View key={index} style={styles.tableRow} wrap={rowMayBreak?.(index) ?? false}>
          <View style={{ width: "100%" }}>
            <View style={{ flexDirection: "row" }} wrap={false}>
              {row.map((cell, cellIndex) => (
                <Cell key={cellIndex} cell={cell} column={columns[cellIndex]} />
              ))}
            </View>
            {renderAfterRow?.(index)}
          </View>
        </View>
      ))}
    </View>
  );
}

/** A boxed note. `alert` is for clinical alerts only (red), and always says what it is in words. */
export function Note({ tone = "info", children }: { tone?: keyof typeof NOTE_TONES; children: string }) {
  return (
    <View style={[styles.note, NOTE_TONES[tone]]} wrap={false}>
      <PdfText>{children}</PdfText>
    </View>
  );
}

/** Plain secondary text (empty states, caps). */
export function Muted({ children }: { children: string }) {
  return <PdfText style={[styles.muted, { marginBottom: 6 }]}>{children}</PdfText>;
}

/** Totals in boxes, like planilla-sv's summary row. */
export function SummaryBoxes({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.summary} wrap={false}>
      {items.map((item) => (
        <View key={item.label} style={styles.summaryBox}>
          <PdfText style={styles.label}>{item.label}</PdfText>
          <PdfText style={styles.summaryValue}>{item.value}</PdfText>
        </View>
      ))}
    </View>
  );
}

/** Signature lines at the end of a document. */
export function Signatures({ labels }: { labels: string[] }) {
  return (
    <View style={styles.signatures} wrap={false}>
      {labels.map((label) => (
        <View key={label} style={styles.signature}>
          <View style={styles.signatureLine} />
          <PdfText style={styles.muted}>{label}</PdfText>
        </View>
      ))}
    </View>
  );
}
