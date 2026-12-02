import type { HelpNote, HelpSection, HelpStep } from '@/i18n/es/help'

/** Folds text for matching: lowercase, no accents («Ñ» → «n», «É» → «e»). */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Words that would match almost every step: dropped unless the query has nothing else. */
const STOP_WORDS = new Set([
  'a', 'al', 'como', 'con', 'de', 'del', 'el', 'en', 'es', 'la', 'las', 'lo', 'los', 'me', 'mi', 'o', 'para',
  'por', 'que', 'se', 'si', 'su', 'un', 'una', 'y', 'yo',
])

/** The words of a query, folded and deduplicated. Empty when there is nothing to search. */
export function searchTerms(query: string): string[] {
  const words = [...new Set(fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean))]
  const meaningful = words.filter((word) => !STOP_WORDS.has(word))
  return meaningful.length > 0 ? meaningful : words
}

/** Whether every term appears somewhere in the texts (as part of a word: «contra» finds «contraseña»). */
function matchesAll(texts: readonly (string | undefined)[], terms: readonly string[]): boolean {
  const haystack = fold(texts.filter(Boolean).join('\n'))
  return terms.every((term) => haystack.includes(term))
}

const noteTexts = (notes: readonly HelpNote[] | undefined) => notes?.flatMap((note) => [note.title, note.text]) ?? []

const stepTexts = (step: HelpStep) => [
  step.title,
  ...step.body,
  ...(step.marks ?? []),
  step.image?.alt,
  ...noteTexts(step.notes),
]

/** Id of a step's card, so the index can link to it: «cola-paso-2». */
export const stepAnchor = (sectionId: string, number: number) => `${sectionId}-paso-${number}`

/** A step title as plain text, without the «» that mark control names. */
export const plainTitle = (title: string) => title.replace(/[«»]/g, '')

export type HelpStepMatch = {
  step: HelpStep
  /** 1-based position in the full section, so «Paso 3» keeps its number when steps 1–2 are filtered out. */
  number: number
}

export type HelpSectionMatch = {
  section: HelpSection
  steps: HelpStepMatch[]
  notes: HelpNote[]
}

/**
 * The guide filtered by a search. A section whose title or intro has every term is kept whole;
 * otherwise only the steps and section notes that have every term (counting the section's title
 * and intro, so «cola emergencia» finds the queue step about emergencies). Without terms,
 * everything is kept.
 */
export function searchHelp(sections: readonly HelpSection[], terms: readonly string[]): HelpSectionMatch[] {
  const all = (section: HelpSection): HelpSectionMatch => ({
    section,
    steps: section.steps.map((step, index) => ({ step, number: index + 1 })),
    notes: section.notes ?? [],
  })
  if (terms.length === 0) return sections.map(all)

  return sections.flatMap((section) => {
    const context = [section.title, section.intro]
    if (matchesAll(context, terms)) return [all(section)]

    const steps = section.steps
      .map((step, index) => ({ step, number: index + 1 }))
      .filter(({ step }) => matchesAll([...context, ...stepTexts(step)], terms))
    const notes = (section.notes ?? []).filter((note) => matchesAll([...context, note.title, note.text], terms))
    return steps.length > 0 || notes.length > 0 ? [{ section, steps, notes }] : []
  })
}

export type HighlightPart = { text: string; hit: boolean }

/**
 * Splits text into the parts that match a term and the rest, ignoring case and accents. The parts
 * keep the original spelling («Contraseña» stays accented when «contrasena» finds it).
 */
export function highlight(text: string, terms: readonly string[]): HighlightPart[] {
  if (terms.length === 0 || text === '') return [{ text, hit: false }]

  // The folded text, and for each of its characters the range of the original character it came from.
  let folded = ''
  const from: number[] = []
  const to: number[] = []
  let offset = 0
  for (const char of text) {
    for (const unit of fold(char)) {
      folded += unit
      from.push(offset)
      to.push(offset + char.length)
    }
    offset += char.length
  }

  const hits: [number, number][] = []
  for (const term of terms) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
      hits.push([from[at], to[at + term.length - 1]])
    }
  }
  if (hits.length === 0) return [{ text, hit: false }]

  hits.sort((a, b) => a[0] - b[0])
  const parts: HighlightPart[] = []
  let cursor = 0
  for (const [start, end] of hits) {
    const last = parts.at(-1)
    if (start < cursor && last?.hit) {
      // Overlaps the previous hit («contra» and «contraseña»): extend it.
      if (end > cursor) {
        last.text += text.slice(cursor, end)
        cursor = end
      }
      continue
    }
    if (start > cursor) parts.push({ text: text.slice(cursor, start), hit: false })
    parts.push({ text: text.slice(Math.max(start, cursor), end), hit: true })
    cursor = end
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false })
  return parts
}
