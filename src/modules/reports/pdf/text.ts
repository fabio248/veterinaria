/**
 * Text for the PDF reports. They use Helvetica, a built-in PDF font drawn with the Windows-1252
 * encoding: Spanish letters, «», —, °, • and € are there, but arrows, emoji and most other Unicode
 * characters are not, and react-pdf would print garbage for them. `pdfText` keeps what the font
 * can draw and replaces the rest, so user input can never break a page. Pure.
 */

/** Windows-1252 characters outside Latin-1 (0x80–0x9F). */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

const REPLACEMENTS: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "↔": "<->",
  "⇒": "=>",
  "≥": ">=",
  "≤": "<=",
  "≠": "!=",
  "≈": "~",
  "−": "-",
  "‐": "-",
  "‑": "-",
  "‒": "-",
  "―": "—",
  "✓": "v",
  "✔": "v",
  "✗": "x",
  "✘": "x",
  "⚠": "!",
  " ": " ",
  " ": " ",
  " ": " ",
  "\t": "  ",
};

/** Emoji, their skin-tone modifiers, flags, joiners and variation selectors: dropped. */
const EMOJI_PARTS = /[\p{M}\u200d\ufe0e\ufe0f]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}/u;

function drawable(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  if (char === "\n") return true;
  if (code >= 0x20 && code <= 0x7e) return true;
  if (code >= 0xa0 && code <= 0xff) return true;
  return CP1252_EXTRA.has(char);
}

/** `value` with only characters Helvetica can draw; unknown ones become their base letter or «?». */
export function pdfText(value: string): string {
  let out = "";
  for (const char of value.replace(/\r\n?/g, "\n")) {
    if (drawable(char)) {
      out += char;
      continue;
    }
    const replacement = REPLACEMENTS[char];
    if (replacement !== undefined) {
      out += replacement;
      continue;
    }
    // «Ā» → «A»: drop combining marks, keep the base letter if the font has it.
    const base = char.normalize("NFD").replace(/\p{M}/gu, "");
    if (base && base !== char && [...base].every(drawable)) {
      out += base;
      continue;
    }
    // Emoji modifiers and joiners carry no text of their own.
    if (EMOJI_PARTS.test(char)) continue;
    out += "?";
  }
  return out;
}
