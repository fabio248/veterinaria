import { describe, expect, it } from 'vitest'

import { classifyQuery, isSearchable } from './classify-query'

describe('classifyQuery', () => {
  it('treats names as text tokens and as a possible paper number', () => {
    const q = classifyQuery('Chelita Martínez')
    expect(q.textTokens).toEqual(['chelita', 'martinez'])
    expect(q.fileNumber).toBe('CHELITA MARTÍNEZ')
    expect(q.phone).toBeNull()
    expect(q.dui).toBeNull()
  })

  it('reads a full phone, with or without +503', () => {
    expect(classifyQuery('7123-5512').phone).toBe('71235512')
    expect(classifyQuery('+503 7123 5512').phone).toBe('71235512')
  })

  it('reads a partial phone (4–7 digits)', () => {
    expect(classifyQuery('5512').phonePartial).toBe('5512')
    expect(classifyQuery('551').phonePartial).toBeNull()
  })

  it('accepts only DUIs with a valid check digit', () => {
    expect(classifyQuery('04512345-3').dui).toBe('045123453')
    expect(classifyQuery('04512345-4').dui).toBeNull()
  })

  it('keeps every interpretation of an ambiguous query', () => {
    const q = classifyQuery('2026-1234')
    expect(q.fileNumber).toBe('2026-1234')
    expect(q.textTokens).toEqual([])
  })

  it('detects email', () => {
    expect(classifyQuery('Karla.G@Example.com').email).toBe('karla.g@example.com')
    expect(classifyQuery('Karla.G@Example.com').textTokens).toEqual([])
  })

  it('drops one-letter tokens and caps at four', () => {
    expect(classifyQuery('a b canela de la o lopez perez').textTokens).toEqual(['canela', 'de', 'la', 'lopez'])
  })
})

describe('isSearchable', () => {
  it('needs two letters, or any digit', () => {
    expect(isSearchable('c')).toBe(false)
    expect(isSearchable(' ca ')).toBe(true)
    expect(isSearchable('7')).toBe(true)
    expect(isSearchable('  ')).toBe(false)
  })
})
