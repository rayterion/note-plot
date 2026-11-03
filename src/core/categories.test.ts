import { describe, expect, it } from 'vitest'
import { categoryFields, categoryIdsOf } from './categories'

describe('categoryIdsOf', () => {
  it('reads old metadata with a single categoryId', () => {
    expect(categoryIdsOf({ categoryId: 'B1' })).toEqual(['B1'])
  })

  it('reads an uncategorized note as no categories', () => {
    expect(categoryIdsOf({ categoryId: null })).toEqual([])
    expect(categoryIdsOf({ categoryId: null, categoryIds: [] })).toEqual([])
  })

  it('reads every category of new metadata', () => {
    expect(categoryIdsOf({ categoryId: 'B1', categoryIds: ['B1', 'B2'] })).toEqual(['B1', 'B2'])
  })

  it('drops repeated ids', () => {
    expect(categoryIdsOf({ categoryId: 'B1', categoryIds: ['B1', 'B2', 'B1'] })).toEqual([
      'B1',
      'B2'
    ])
  })

  it('trusts categoryId when an older app changed it and left categoryIds stale', () => {
    // Versão antiga trocou a categoria (só conhece categoryId) e manteve a lista velha.
    expect(categoryIdsOf({ categoryId: 'B3', categoryIds: ['B1', 'B2'] })).toEqual(['B3'])
    // Versão antiga tirou a nota da categoria.
    expect(categoryIdsOf({ categoryId: null, categoryIds: ['B1', 'B2'] })).toEqual([])
  })
})

describe('categoryFields', () => {
  it('writes the list and, for older app versions, the first one as categoryId', () => {
    expect(categoryFields(['B1', 'B2'])).toEqual({ categoryId: 'B1', categoryIds: ['B1', 'B2'] })
    expect(categoryFields([])).toEqual({ categoryId: null, categoryIds: [] })
  })

  it('round-trips through categoryIdsOf', () => {
    for (const ids of [[], ['B1'], ['B1', 'B2', 'B3']]) {
      expect(categoryIdsOf(categoryFields(ids))).toEqual(ids)
    }
  })
})
