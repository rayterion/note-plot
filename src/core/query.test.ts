import { describe, expect, it } from 'vitest'
import { parseQuery } from './query'

// Datas no fuso local, como o usuário as lê.
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)
const now = new Date(2026, 10, 3, 15, 30) // 3 nov 2026, 15h30

describe('parseQuery — text', () => {
  it('keeps plain words as the text part', () => {
    expect(parseQuery('trocar lâmpada', now)).toMatchObject({
      text: 'trocar lâmpada',
      warnings: []
    })
  })

  it('is empty for blank input', () => {
    expect(parseQuery('   ', now)).toMatchObject({ text: '', isEmpty: true })
  })

  it('treats unknown prefixes as text', () => {
    expect(parseQuery('http://x.com', now).text).toBe('http://x.com')
  })

  it('is case-insensitive on the filter name', () => {
    expect(parseQuery('CAT:casa', now).filters.categories).toEqual(['casa'])
  })
})

describe('parseQuery — cat: tag: ligada:', () => {
  it('collects several filters and leaves the rest as text', () => {
    const q = parseQuery('cat:casa luz tag:urgente ligada:conta', now)
    expect(q.text).toBe('luz')
    expect(q.filters).toMatchObject({
      categories: ['casa'],
      tags: ['urgente'],
      linkedTo: ['conta']
    })
    expect(q.isEmpty).toBe(false)
  })

  it('accepts quoted values with spaces', () => {
    expect(parseQuery('cat:"minha casa" x', now).filters.categories).toEqual(['minha casa'])
  })

  it('accepts a # on tag values', () => {
    expect(parseQuery('tag:#urgente', now).filters.tags).toEqual(['urgente'])
  })

  it('warns about a filter without value', () => {
    const q = parseQuery('cat: luz', now)
    expect(q.filters.categories).toEqual([])
    expect(q.warnings).toHaveLength(1)
  })
})

describe('parseQuery — data:', () => {
  const range = (input: string) => parseQuery(input, now).filters.dates[0]

  it('a day', () => {
    expect(range('data:2026-11-02')).toEqual({ from: day(2026, 11, 2), to: day(2026, 11, 3) })
  })

  it('a month', () => {
    expect(range('data:2026-02')).toEqual({ from: day(2026, 2, 1), to: day(2026, 3, 1) })
  })

  it('a year', () => {
    expect(range('data:2025')).toEqual({ from: day(2025, 1, 1), to: day(2026, 1, 1) })
  })

  it('after and before a period', () => {
    expect(range('data:>2026-10')).toEqual({ from: day(2026, 11, 1) })
    expect(range('data:>=2026-10')).toEqual({ from: day(2026, 10, 1) })
    expect(range('data:<2026-10')).toEqual({ to: day(2026, 10, 1) })
    expect(range('data:<=2026-10')).toEqual({ to: day(2026, 11, 1) })
  })

  it('an inclusive range', () => {
    expect(range('data:2026-10-01..2026-10-31')).toEqual({
      from: day(2026, 10, 1),
      to: day(2026, 11, 1)
    })
  })

  it('hoje, ontem and last N days', () => {
    expect(range('data:hoje')).toEqual({ from: day(2026, 11, 3), to: day(2026, 11, 4) })
    expect(range('data:ontem')).toEqual({ from: day(2026, 11, 2), to: day(2026, 11, 3) })
    expect(range('data:7d')).toEqual({ from: day(2026, 10, 28), to: day(2026, 11, 4) })
  })

  it('warns and ignores an invalid date', () => {
    const q = parseQuery('data:amanhã luz', now)
    expect(q.filters.dates).toEqual([])
    expect(q.warnings[0]).toMatch(/amanhã/)
    expect(q.text).toBe('luz')
  })

  it('rejects impossible dates', () => {
    expect(parseQuery('data:2026-13-01', now).warnings).toHaveLength(1)
    expect(parseQuery('data:2026-02-30', now).warnings).toHaveLength(1)
  })
})

describe('parseQuery — study filters (Fase 7)', () => {
  it('estado:, vence: and espaço: (with or without accent)', () => {
    const q = parseQuery('estado:novo vence:hoje espaço:todos mitose', now)
    expect(q.filters).toMatchObject({ states: ['novo'], due: ['hoje'], space: ['todos'] })
    expect(q.text).toBe('mitose')
    expect(parseQuery('espaco:estudos', now).filters.space).toEqual(['estudos'])
  })

  it('warns about unknown values', () => {
    expect(parseQuery('estado:talvez', now).warnings[0]).toMatch(/estado:talvez/)
    expect(parseQuery('vence:ontem', now).warnings[0]).toMatch(/vence:ontem/)
    expect(parseQuery('espaço:lixo', now).warnings[0]).toMatch(/espaço:lixo/)
  })
})

describe('parseQuery — memoria: (tinta da memória)', () => {
  it('accepts the five levels, with or without accent and case', () => {
    expect(parseQuery('memoria:fraca', now).filters.memory).toEqual([1])
    expect(parseQuery('memória:APAGADA', now).filters.memory).toEqual([0])
    expect(parseQuery('memoria:desbotando memoria:boa memoria:firme', now).filters.memory).toEqual([
      2, 3, 4
    ])
  })

  it('combines with text and the other filters', () => {
    const q = parseQuery('memoria:fraca cat:bio mitose', now)
    expect(q.filters).toMatchObject({ memory: [1], categories: ['bio'] })
    expect(q.text).toBe('mitose')
    expect(q.isEmpty).toBe(false)
  })

  it('warns about an unknown level and ignores it', () => {
    const q = parseQuery('memoria:otima', now)
    expect(q.warnings[0]).toMatch(/memória:otima/)
    expect(q.filters.memory).toEqual([])
  })
})

describe('parseQuery — tarefas: (checklists)', () => {
  it('reads the values, singular or plural, with or without accent', () => {
    expect(parseQuery('tarefas:abertas', now).filters.tasks).toEqual(['abertas'])
    expect(parseQuery('tarefa:aberta', now).filters.tasks).toEqual(['abertas'])
    expect(parseQuery('tarefas:pendentes', now).filters.tasks).toEqual(['abertas'])
    expect(parseQuery('tarefas:FEITAS tarefas:não', now).filters.tasks).toEqual(['feitas', 'nao'])
    expect(parseQuery('tarefas:sim', now).filters.tasks).toEqual(['sim'])
  })

  it('alone it is already a search, and it combines with text', () => {
    expect(parseQuery('tarefas:abertas', now).isEmpty).toBe(false)
    expect(parseQuery('tarefas:abertas mercado', now).text).toBe('mercado')
  })

  it('warns about an unknown value, including names of object properties', () => {
    for (const value of ['talvez', 'toString', 'constructor']) {
      const q = parseQuery(`tarefas:${value}`, now)
      expect(q.warnings).toEqual([`Valor desconhecido em tarefas:${value}`])
      expect(q.filters.tasks).toEqual([])
    }
  })
})

describe('parseQuery — area:', () => {
  it('collects area names, quoted or not, and leaves the rest as text', () => {
    const q = parseQuery('area:bio área:"segundo semestre" mitose', now)
    expect(q.filters.areas).toEqual(['bio', 'segundo semestre'])
    expect(q.text).toBe('mitose')
    expect(q.isEmpty).toBe(false)
  })

  it('an area filter alone is a search (lists what is inside)', () => {
    expect(parseQuery('area:bio', now).isEmpty).toBe(false)
  })

  it('warns about area: without a value', () => {
    const q = parseQuery('area: x', now)
    expect(q.filters.areas).toEqual([])
    expect(q.warnings).toHaveLength(1)
  })
})
