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
