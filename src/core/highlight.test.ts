import { describe, expect, it } from 'vitest'
import { formatDay, highlightedNotes, isDay, isHighlighted, localDay } from './highlight'

describe('isDay', () => {
  it('accepts real calendar days as AAAA-MM-DD', () => {
    expect(isDay('2026-11-04')).toBe(true)
    expect(isDay('2028-02-29')).toBe(true)
  })

  it.each([
    ['impossible day', '2026-02-30'],
    ['impossible month', '2026-13-01'],
    ['not a leap year', '2027-02-29'],
    ['a full timestamp', '2026-11-04T10:00:00.000Z'],
    ['Brazilian format', '04/11/2026'],
    ['missing padding', '2026-1-4'],
    ['empty', ''],
    ['null', null],
    ['undefined', undefined],
    ['number', 20261104]
  ])('rejects %s', (_label, value) => {
    expect(isDay(value)).toBe(false)
  })
})

describe('localDay', () => {
  it('uses the local calendar, not UTC', () => {
    // Construído em horário local: 23h30 continua no dia 4 em qualquer fuso.
    expect(localDay(new Date(2026, 10, 4, 23, 30))).toBe('2026-11-04')
    expect(localDay(new Date(2026, 10, 5, 0, 30))).toBe('2026-11-05')
  })

  it('pads month and day', () => {
    expect(localDay(new Date(2026, 0, 2, 12))).toBe('2026-01-02')
  })
})

describe('isHighlighted', () => {
  const today = '2026-11-04'

  it('starts on the configured day', () => {
    expect(isHighlighted({ highlightDate: today }, today)).toBe(true)
  })

  it('stays highlighted on every day after it, until the date is removed', () => {
    expect(isHighlighted({ highlightDate: '2026-11-03' }, today)).toBe(true)
    expect(isHighlighted({ highlightDate: '2020-01-01' }, today)).toBe(true)
  })

  it('does not highlight before the day', () => {
    expect(isHighlighted({ highlightDate: '2026-11-05' }, today)).toBe(false)
  })

  it('does not highlight a note without a date', () => {
    expect(isHighlighted({ highlightDate: null }, today)).toBe(false)
  })

  it('compares across month and year boundaries', () => {
    expect(isHighlighted({ highlightDate: '2026-12-31' }, '2027-01-01')).toBe(true)
    expect(isHighlighted({ highlightDate: '2027-01-01' }, '2026-12-31')).toBe(false)
  })
})

describe('highlightedNotes', () => {
  const note = (
    id: string,
    space: 'notes' | 'study',
    highlightDate: string | null,
    title = id
  ) => ({
    id,
    space,
    highlightDate,
    title
  })

  it('keeps only the notes highlighted today in that space', () => {
    const notes = [
      note('A', 'notes', '2026-11-04'),
      note('B', 'notes', '2026-11-05'),
      note('C', 'notes', null),
      note('D', 'study', '2026-11-01')
    ]

    expect(highlightedNotes(notes, 'notes', '2026-11-04').map((n) => n.id)).toEqual(['A'])
    expect(highlightedNotes(notes, 'study', '2026-11-04').map((n) => n.id)).toEqual(['D'])
  })

  it('lists the oldest first, then by title', () => {
    const notes = [
      note('A', 'notes', '2026-11-04', 'b'),
      note('B', 'notes', '2026-11-01', 'z'),
      note('C', 'notes', '2026-11-04', 'a')
    ]

    expect(highlightedNotes(notes, 'notes', '2026-11-04').map((n) => n.id)).toEqual(['B', 'C', 'A'])
  })
})

describe('formatDay', () => {
  it('shows the day the Brazilian way', () => {
    expect(formatDay('2026-11-04')).toBe('04/11/2026')
  })
})
