import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { helpCopy, helpSections } from '@/i18n/es/help'

/**
 * The guide names controls between «comillas», exactly as the app shows them. When a button is
 * renamed or removed, the guide must change in the same PR (.claude/rules/help-guide.md): this
 * fails when a «…» matches no text anywhere in the app's code.
 */

/** «…» in the guide that are not text of our code, with the reason. Keep it short. */
const NOT_CONTROLS: Record<string, string> = {
  atrás: "the browser's back button, not ours",
  'Siguiente: Propietario': 'composed at runtime: the «Siguiente: …» label plus the step name',
  'Siguiente: Hoy': 'composed at runtime: the «Siguiente: …» label plus the step name',
}

const SRC = path.resolve(__dirname, '../../..')
const SKIP_DIRS = new Set(['generated', 'node_modules'])

/** Comments name controls too («Iniciar atención» in a doc comment): only code counts. */
function withoutComments(code: string) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

/** Every non-test source file of the app except the guide itself, concatenated. */
function appSource() {
  const parts: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full)
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !full.endsWith(path.join('i18n', 'es', 'help.ts'))) {
        parts.push(withoutComments(readFileSync(full, 'utf8')))
      }
    }
  }
  walk(SRC)
  return parts.join('\n')
}

/** The guide's data (not its doc comments), as one string. */
const guideText = JSON.stringify([helpSections, helpCopy])

function controlNames() {
  return [...new Set([...guideText.matchAll(/«([^»]+)»/g)].map((match) => match[1]))].sort()
}

/**
 * «Usar a …» names a label with a name inside, «2.ª vez hoy» one with a number: the fixed
 * parts must exist (`${times}.ª vez hoy` in the code).
 */
function inCode(source: string, name: string) {
  const parts = name
    .replace(/\s*…$/, '')
    .split(/\d+/)
    .map((part) => part.trim())
    .filter(Boolean)
  return parts.every((part) => source.includes(part))
}

describe('user guide control names', () => {
  const source = appSource()

  it('finds controls in the guide', () => {
    expect(controlNames().length).toBeGreaterThan(50)
  })

  it.each(controlNames().filter((name) => !(name in NOT_CONTROLS)))('«%s» exists in the app', (name) => {
    expect(inCode(source, name), `«${name}» is named in /ayuda but no code shows it. Update src/i18n/es/help.ts (or NOT_CONTROLS if it isn't a control).`).toBe(true)
  })

  it('keeps no stale entries in NOT_CONTROLS', () => {
    const names = new Set(controlNames())
    expect(Object.keys(NOT_CONTROLS).filter((name) => !names.has(name))).toEqual([])
  })
})
