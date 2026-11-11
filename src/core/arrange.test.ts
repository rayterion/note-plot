import { describe, expect, it } from 'vitest'
import {
  ARRANGE_MODES,
  ARRANGE_SPECS,
  arrangeOrder,
  isArrangeMode,
  nextArrangeMode
} from './arrange'
import { BLOCK_COLUMNS } from './layout'

const note = (id: string, title: string, x: number, y: number, updatedAt = '2026-01-01') => ({
  id,
  title,
  updatedAt,
  position: { x, y }
})

describe('arrange modes', () => {
  it('start with the grid (what the button always did) and go round', () => {
    expect(nextArrangeMode(null)).toBe('grid')
    const seen = [nextArrangeMode(null)]
    for (let i = 1; i < ARRANGE_MODES.length; i++) seen.push(nextArrangeMode(seen.at(-1)!))
    expect(seen).toEqual(ARRANGE_MODES)
    expect(nextArrangeMode(seen.at(-1)!)).toBe('grid')
  })

  it('there are several, each with its own label', () => {
    expect(ARRANGE_MODES.length).toBeGreaterThanOrEqual(4)
    expect(new Set(ARRANGE_MODES.map((m) => ARRANGE_SPECS[m].label)).size).toBe(
      ARRANGE_MODES.length
    )
  })

  it('none is wider than the grid, so neighbouring blocks never invade each other', () => {
    for (const mode of ARRANGE_MODES) {
      expect(ARRANGE_SPECS[mode].columns).toBeGreaterThanOrEqual(1)
      expect(ARRANGE_SPECS[mode].columns).toBeLessThanOrEqual(BLOCK_COLUMNS)
    }
  })

  it('recognises a mode name', () => {
    expect(isArrangeMode('column')).toBe(true)
    expect(isArrangeMode('toString')).toBe(false)
    expect(isArrangeMode(undefined)).toBe(false)
    expect(isArrangeMode(3)).toBe(false)
  })
})

describe('arrangeOrder', () => {
  const notes = [
    note('c', 'banana', 300, 0, '2026-03-01'),
    note('a', 'Érica', 0, 100, '2026-01-01'),
    note('b', 'abacate', 0, 0, '2026-02-01')
  ]
  const ids = (mode: Parameters<typeof arrangeOrder>[1], list = notes) =>
    arrangeOrder(list, mode).map((n) => n.id)

  it('the grid, the column and the pairs keep the reading order', () => {
    for (const mode of ['grid', 'column', 'pairs'] as const) {
      expect(ids(mode)).toEqual(['b', 'c', 'a'])
    }
  })

  it('by title ignores accents and case', () => {
    expect(ids('title')).toEqual(['b', 'c', 'a'])
    expect(
      ids('title', [note('1', 'zebra', 0, 0), note('2', 'Água', 9, 9), note('3', 'árvore', 5, 5)])
    ).toEqual(['2', '3', '1'])
  })

  it('by title counts numbers as numbers and leaves untitled notes for last', () => {
    expect(
      ids('title', [
        note('1', 'Aula 10', 0, 0),
        note('2', '', 0, 0),
        note('3', 'Aula 2', 0, 0),
        note('4', '   ', 5, 0)
      ])
    ).toEqual(['3', '1', '2', '4'])
  })

  it('most recent first, by the edit date', () => {
    expect(ids('recent')).toEqual(['c', 'b', 'a'])
  })

  it('ties fall back to the reading order, then the id, so the result is always the same', () => {
    const same = [note('z', 'igual', 0, 0), note('y', 'igual', 0, 0), note('x', 'igual', -5, 0)]
    expect(ids('title', same)).toEqual(['x', 'y', 'z'])
    expect(ids('recent', same)).toEqual(['x', 'y', 'z'])
    expect(ids('grid', same)).toEqual(['x', 'y', 'z'])
  })

  it('does not change the list it was given', () => {
    const before = notes.map((n) => n.id)
    arrangeOrder(notes, 'title')
    expect(notes.map((n) => n.id)).toEqual(before)
  })
})
