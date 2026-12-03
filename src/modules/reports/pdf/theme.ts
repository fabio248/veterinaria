/**
 * Look of the PDF reports. A PDF can't read the app's CSS tokens (src/styles/tokens.css), so this is
 * the one place that spells colors for print: the light-theme values of the semantic tokens (keep in sync with tokens.css), used
 * only by the PDF building blocks. Same rules as the screen: teal for accents, crimson only for the
 * brand mark, red only for clinical alerts (allergies, «Anormal»), and never color alone (every
 * colored thing also has its text).
 */
export const PDF_COLORS = {
  /** content-primary */
  text: "#14181B",
  /** content-secondary */
  muted: "#55606A",
  /** border-subtle */
  rule: "#E2E5E8",
  /** border-default */
  ruleStrong: "#CBD1D6",
  /** surface-subtle: table header rows, summary boxes */
  band: "#ECEEF0",
  /** action-primary (teal): section accents */
  accent: "#0E6F64",
  /** surface-brand-subtle */
  accentSubtle: "#E3F4F1",
  /** content-brand (crimson): the clinic mark only */
  brand: "#9B1B21",
  /** feedback-error: clinical alerts only, always with text */
  alert: "#B3261E",
  alertSubtle: "#FDECEA",
  /** feedback-warning */
  warning: "#8a5a00",
  warningSubtle: "#fff4db",
} as const;

export const PDF_FONT = {
  regular: "Helvetica",
  bold: "Helvetica-Bold",
  italic: "Helvetica-Oblique",
} as const;

export const PDF_SIZE = {
  body: 9,
  small: 7.5,
  label: 7,
  heading: 11,
  title: 14,
} as const;

/** Letter, like planilla-sv; the footer lives in the bottom margin. */
export const PDF_PAGE = {
  size: "LETTER",
  /** Letter height in points, per orientation (the footer is placed from the top). */
  height: { portrait: 792, landscape: 612 },
  /** Distance from the bottom edge to the footer text. */
  footerFromBottom: 32,
  padding: { top: 36, horizontal: 40, bottom: 56 },
} as const;
