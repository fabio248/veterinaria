import { describe, expect, it } from 'vitest'

import { helpSections } from '@/i18n/es/help'

import { highlight, searchHelp, searchTerms } from './search'

const found = (query: string) =>
  searchHelp(helpSections, searchTerms(query)).map(({ section, steps }) => ({
    section: section.id,
    steps: steps.map(({ step }) => step.title),
  }))

const hits = (text: string, query: string) =>
  highlight(text, searchTerms(query))
    .filter((part) => part.hit)
    .map((part) => part.text)

describe('searchTerms', () => {
  it('folds case and accents and drops filler words', () => {
    expect(searchTerms('  ¿Cómo cambio la CONTRASEÑA? ')).toEqual(['cambio', 'contrasena'])
  })

  it('keeps filler words when there is nothing else to search', () => {
    expect(searchTerms('de')).toEqual(['de'])
  })

  it('is empty for a blank query', () => {
    expect(searchTerms('   ')).toEqual([])
  })
})

describe('searchHelp', () => {
  it('keeps the whole guide without terms', () => {
    const all = searchHelp(helpSections, [])
    expect(all).toHaveLength(helpSections.length)
    expect(all.every(({ section, steps }) => steps.length === section.steps.length)).toBe(true)
  })

  it('finds steps by words in their body, marks or notes, without accents', () => {
    expect(found('contrasena olvidaste')).toEqual([{ section: 'primeros-pasos', steps: ['Inicia sesión'] }])
  })

  it('needs every word in the same step', () => {
    expect(found('borrador bitácora')).toEqual([])
  })

  it('counts the section title, so a word from it narrows the steps', () => {
    const queue = found('cola restaurar').find((match) => match.section === 'cola')
    expect(queue?.steps).toEqual(['Llama al paciente e inicia la atención'])
  })

  it('keeps a section whole when its title matches', () => {
    const admin = helpSections.find((section) => section.id === 'administracion')!
    expect(found('usuarios y bitácora')).toContainEqual({
      section: 'administracion',
      steps: admin.steps.map((step) => step.title),
    })
  })

  it('keeps each step its number in the full section', () => {
    const [consulta] = searchHelp(helpSections, searchTerms('irreversible'))
    expect(consulta.steps.map(({ number }) => number)).toEqual([6])
  })

  it('finds section notes on their own', () => {
    const [queue] = searchHelp(helpSections, searchTerms('otro teléfono'))
    expect(queue.section.id).toBe('cola')
    expect(queue.notes.map((note) => note.title)).toEqual(['«Este turno cambió desde otro teléfono»'])
  })
})

describe('highlight', () => {
  it('marks matches in the original spelling', () => {
    expect(hits('Cambia tu Contraseña aquí', 'contrasena')).toEqual(['Contraseña'])
  })

  it('marks every occurrence of every term', () => {
    expect(hits('La cola y la Cola de hoy', 'cola hoy')).toEqual(['cola', 'Cola', 'hoy'])
  })

  it('merges overlapping terms into one mark', () => {
    expect(highlight('contraseña', ['contra', 'rasena'])).toEqual([{ text: 'contraseña', hit: true }])
  })

  it('returns the text untouched without a match', () => {
    expect(highlight('Llamar siguiente', ['cola'])).toEqual([{ text: 'Llamar siguiente', hit: false }])
  })

  it('rebuilds the original text exactly', () => {
    const text = '«Guardar borrador». Ñandú, acción y niño.'
    expect(highlight(text, ['nandu', 'accion', 'o']).map((part) => part.text).join('')).toBe(text)
  })
})
