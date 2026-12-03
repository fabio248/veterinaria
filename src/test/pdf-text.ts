import { inflateSync } from "node:zlib";

/**
 * The text drawn in a PDF made by @react-pdf/renderer (built-in Helvetica, Windows-1252), for
 * tests: inflates every content stream and decodes its `TJ` / `Tj` strings. One line per text
 * operation, so a phrase that wraps across lines may be split; check short, unwrapped text.
 * Not a general PDF parser.
 */
export function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf).toString("latin1");
  const decoder = new TextDecoder("windows-1252");
  const lines: string[] = [];
  // Each stream is read by its /Length: compressed bytes may themselves end in "\r" or "\n".
  const streams = /\/Length (\d+)[^>]*>>\s*stream\r?\n/g;
  for (let match = streams.exec(raw); match; match = streams.exec(raw)) {
    const start = match.index + match[0].length;
    let content: string;
    try {
      content = inflateSync(Buffer.from(raw.slice(start, start + Number(match[1])), "latin1")).toString("latin1");
    } catch {
      continue;
    }
    const ops = /\[((?:<[0-9a-fA-F]*>|-?[\d.]+|\s)*)\]\s*TJ|<([0-9a-fA-F]*)>\s*Tj/g;
    for (let op = ops.exec(content); op; op = ops.exec(content)) {
      const hex = op[1] !== undefined ? [...op[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((part) => part[1]).join("") : op[2];
      lines.push(decoder.decode(Buffer.from(hex, "hex")));
    }
  }
  return lines.join("\n");
}

/** Pages in a PDF (counts the page objects). */
export function pdfPageCount(pdf: Uint8Array): number {
  return (Buffer.from(pdf).toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
}

export type PdfTextRun = { page: number; x: number; y: number; size: number; text: string };

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

/**
 * Every text run drawn in a react-pdf PDF with its page, position (PDF points, y from the top of
 * the page) and font size: follows `q`/`Q`/`cm` and `Tm`. One content stream per page, in order.
 * For layout tests (overlaps); not a general PDF parser.
 */
export function pdfTextRuns(pdf: Uint8Array): PdfTextRun[] {
  const raw = Buffer.from(pdf).toString("latin1");
  const decoder = new TextDecoder("windows-1252");
  const runs: PdfTextRun[] = [];
  const streams = /\/Length (\d+)[^>]*>>\s*stream\r?\n/g;
  let page = 0;
  for (let match = streams.exec(raw); match; match = streams.exec(raw)) {
    const start = match.index + match[0].length;
    let content: string;
    try {
      content = inflateSync(Buffer.from(raw.slice(start, start + Number(match[1])), "latin1")).toString("latin1");
    } catch {
      continue;
    }
    if (!/\bBT\b/.test(content)) continue;
    page += 1;
    let ctm: Matrix = IDENTITY;
    const stack: Matrix[] = [];
    let tm: Matrix = IDENTITY;
    let size = 0;
    for (const line of content.split("\n")) {
      const parts = line.trim().split(/\s+/);
      const op = parts.at(-1);
      if (op === "q") stack.push(ctm);
      else if (op === "Q") ctm = stack.pop() ?? IDENTITY;
      else if (op === "cm" && parts.length === 7) ctm = multiply(parts.slice(0, 6).map(Number) as Matrix, ctm);
      else if (op === "Tm" && parts.length === 7) tm = parts.slice(0, 6).map(Number) as Matrix;
      else if (op === "Tf") size = Number(parts[1]);
      else if (op === "TJ" || op === "Tj") {
        const hex = [...line.matchAll(/<([0-9a-fA-F]*)>/g)].map((part) => part[1]).join("");
        const [, , , , x, y] = multiply(tm, ctm);
        // The page is drawn flipped (`1 0 0 -1 0 792 cm`), so device y grows downwards from the top.
        runs.push({ page, x, y: 792 - y, size, text: decoder.decode(Buffer.from(hex, "hex")) });
      }
    }
  }
  return runs;
}

/**
 * Pairs of text runs drawn over each other: same page, horizontally overlapping (width estimated
 * from the length) and closer vertically than most of a line. Runs on the same baseline are the
 * same line (a wrapped paragraph or styled runs side by side) and are skipped.
 */
export function overlappingRuns(runs: PdfTextRun[]): [PdfTextRun, PdfTextRun][] {
  const width = (run: PdfTextRun) => run.text.length * run.size * 0.42;
  const pairs: [PdfTextRun, PdfTextRun][] = [];
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i];
      const b = runs[j];
      if (a.page !== b.page || !a.text.trim() || !b.text.trim()) continue;
      const dy = Math.abs(a.y - b.y);
      if (dy < 0.5 || dy >= 0.8 * Math.min(a.size, b.size)) continue;
      if (a.x < b.x + width(b) && b.x < a.x + width(a)) pairs.push([a, b]);
    }
  }
  return pairs;
}
