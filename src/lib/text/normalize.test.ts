import { describe, expect, it } from 'vitest'

import { normalizeText, tidyText } from './normalize'

describe('normalizeText', () => {
  it('folds accents, case and punctuation', () => {
    expect(normalizeText("  María  José O'Neil ")).toBe('maria jose o neil')
  })

  it('keeps ñ distinguishable only by its base letter', () => {
    expect(normalizeText('Peña')).toBe('pena')
  })

  it('keeps digits', () => {
    expect(normalizeText('Firulais 2')).toBe('firulais 2')
  })
})

describe('tidyText', () => {
  it('trims and collapses spaces but keeps accents and case', () => {
    expect(tidyText('  Ana   Gabriela ')).toBe('Ana Gabriela')
  })
})
