import { describe, expect, it } from 'vitest'

import { ariaSort, compareValues, nextSort, sortOptionLabel, sortRows, type SortField } from './sort'

const NAME: SortField<'name' | 'createdAt'> = { key: 'name', label: 'Nombre' }
const CREATED: SortField<'name' | 'createdAt'> = {
  key: 'createdAt',
  label: 'Creación',
  defaultDirection: 'desc',
  directionLabels: { asc: 'más antiguo primero', desc: 'más reciente primero' },
}

describe('compareValues', () => {
  it('uses Spanish collation, ignoring accents and case', () => {
    const names = ['zoe', 'Ñandú', 'Álvaro', 'beatriz', 'nora', 'alba']
    expect([...names].sort(compareValues)).toEqual(['alba', 'Álvaro', 'beatriz', 'nora', 'Ñandú', 'zoe'])
    expect(compareValues('ÉLIDA', 'elida')).toBe(0)
  })

  it('compares numbers and dates', () => {
    expect(compareValues(2, 10)).toBeLessThan(0)
    expect(compareValues(new Date('2026-02-01'), new Date('2026-01-01'))).toBeGreaterThan(0)
  })
})

describe('sortRows', () => {
  const rows = [
    { id: 1, group: 'b', name: 'Carla' },
    { id: 2, group: 'a', name: null },
    { id: 3, group: 'b', name: 'ana' },
    { id: 4, group: 'a', name: 'Bruno' },
    { id: 5, group: 'a', name: '' },
  ]
  const value = (row: (typeof rows)[number], key: 'group' | 'name') => row[key]
  const ids = (sorted: typeof rows) => sorted.map((row) => row.id)

  it('sorts both directions and keeps empty values last in both', () => {
    expect(ids(sortRows(rows, { key: 'name', direction: 'asc' }, value))).toEqual([3, 4, 1, 2, 5])
    expect(ids(sortRows(rows, { key: 'name', direction: 'desc' }, value))).toEqual([1, 4, 3, 2, 5])
  })

  it('is stable: ties keep the incoming order in either direction', () => {
    expect(ids(sortRows(rows, { key: 'group', direction: 'asc' }, value))).toEqual([2, 4, 5, 1, 3])
    expect(ids(sortRows(rows, { key: 'group', direction: 'desc' }, value))).toEqual([1, 3, 2, 4, 5])
  })

  it('returns a copy and leaves the input untouched', () => {
    const before = ids(rows)
    expect(sortRows(rows, { key: 'name', direction: 'asc' }, value)).not.toBe(rows)
    expect(ids(rows)).toEqual(before)
  })
})

describe('nextSort / ariaSort / sortOptionLabel', () => {
  it('flips the active field and starts another one in its default direction', () => {
    expect(nextSort({ key: 'name', direction: 'asc' }, NAME)).toEqual({ key: 'name', direction: 'desc' })
    expect(nextSort({ key: 'name', direction: 'desc' }, NAME)).toEqual({ key: 'name', direction: 'asc' })
    expect(nextSort({ key: 'name', direction: 'asc' }, CREATED)).toEqual({ key: 'createdAt', direction: 'desc' })
  })

  it('gives aria-sort to the active column only', () => {
    expect(ariaSort({ key: 'name', direction: 'asc' }, 'name')).toBe('ascending')
    expect(ariaSort({ key: 'name', direction: 'desc' }, 'name')).toBe('descending')
    expect(ariaSort({ key: 'name', direction: 'asc' }, 'createdAt')).toBeUndefined()
  })

  it('labels options with the field and what the direction means', () => {
    expect(sortOptionLabel(NAME, 'asc')).toBe('Nombre (A–Z)')
    expect(sortOptionLabel(CREATED, 'desc')).toBe('Creación (más reciente primero)')
  })
})
