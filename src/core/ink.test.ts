import { describe, expect, it } from 'vitest'
import {
  cardInk,
  countFading,
  FADING_QUERY,
  INK_NAMES,
  inkLevel,
  inkThresholds,
  type InkLevel
} from './ink'
import { parseQuery } from './query'
import type { CardState, Review } from './model'
import type { Scheduler } from './ports'
import { DEFAULT_STUDY_SETTINGS, type StudyCard } from './study'

const settings = DEFAULT_STUDY_SETTINGS

function state(over: Partial<CardState> = {}): CardState {
  return {
    due: '2026-11-10T12:00:00.000Z',
    stability: 5,
    difficulty: 5,
    scheduledDays: 5,
    learningSteps: 0,
    reps: 1,
    lapses: 0,
    phase: 'review',
    lastReview: '2026-11-05T12:00:00.000Z',
    ...over
  }
}

function card(over: Partial<StudyCard> = {}, rating: Review['rating'] = 3): StudyCard {
  return {
    noteId: 'A',
    categoryIds: [],
    meta: { id: 'A', addedAt: '2026-11-01T12:00:00.000Z', suspended: false, buriedUntil: null },
    state: state(),
    firstReviewAt: '2026-11-05T12:00:00.000Z',
    lastReview: {
      id: 'R1',
      noteId: 'A',
      at: '2026-11-05T12:00:00.000Z',
      rating,
      durationMs: 1000,
      contentHash: 'h',
      installId: 'pc1'
    },
    noteHash: 'h',
    ...over
  }
}

/** Devolve sempre o mesmo r: aqui só importa a regra da tinta, não a curva. */
const fixedR = (r: number): Scheduler => ({
  empty: () => state({ phase: 'new' }),
  next: (s) => s,
  retrievability: () => r
})

const now = new Date('2026-11-06T12:00:00.000Z')

describe('inkLevel', () => {
  it('uses the bands of the plan at 90% retention', () => {
    expect(inkLevel(1, 0.9)).toBe(4)
    expect(inkLevel(0.95, 0.9)).toBe(4)
    expect(inkLevel(0.94, 0.9)).toBe(3)
    expect(inkLevel(0.9, 0.9)).toBe(3)
    expect(inkLevel(0.89, 0.9)).toBe(2)
    expect(inkLevel(0.85, 0.9)).toBe(2)
    expect(inkLevel(0.84, 0.9)).toBe(1)
    expect(inkLevel(0.75, 0.9)).toBe(1)
    expect(inkLevel(0.74, 0.9)).toBe(0)
    expect(inkLevel(0, 0.9)).toBe(0)
  })

  it.each([0.7, 0.8, 0.9, 0.95, 0.99])('moves the bands with the retention (%s)', (retention) => {
    const [firm, good, fading, weak] = inkThresholds(retention)
    expect(firm).toBeCloseTo((1 + retention) / 2)
    expect(good).toBeCloseTo(retention)
    expect(fading).toBeCloseTo(retention - 0.05)
    expect(weak).toBeCloseTo(retention - 0.15)
    expect(inkLevel(firm, retention)).toBe(4)
    expect(inkLevel(good, retention)).toBe(3)
    expect(inkLevel(fading, retention)).toBe(2)
    expect(inkLevel(weak, retention)).toBe(1)
  })

  it.each([0.7, 0.9, 0.99])('a lower chance never gives more ink (%s)', (retention) => {
    let previous: InkLevel = 4
    for (let r = 1; r >= 0; r -= 0.01) {
      const level = inkLevel(r, retention)
      expect(level).toBeLessThanOrEqual(previous)
      previous = level
    }
  })

  it('names every level', () => {
    expect(INK_NAMES).toEqual(['apagada', 'fraca', 'desbotando', 'boa', 'firme'])
  })
})

describe('cardInk', () => {
  it('follows the chance of remembering', () => {
    expect(cardInk(card(), now, settings, fixedR(0.97))).toBe(4)
    expect(cardInk(card(), now, settings, fixedR(0.6))).toBe(0)
  })

  it('a new card has no memory to fade', () => {
    const fresh = card({ state: state({ phase: 'new' }), lastReview: null })
    expect(cardInk(fresh, now, settings, fixedR(0))).toBeNull()
  })

  it('a suspended card left the system', () => {
    const paused = card({ meta: { ...card().meta, suspended: true } })
    expect(cardInk(paused, now, settings, fixedR(0.5))).toBeNull()
  })

  it('a buried card keeps fading: postponing does not stop forgetting', () => {
    const buried = card({ meta: { ...card().meta, buriedUntil: '2026-11-20T04:00:00.000Z' } })
    expect(cardInk(buried, now, settings, fixedR(0.6))).toBe(0)
  })

  describe('after a wrong answer', () => {
    it('stays at most weak, even with r back at 1', () => {
      expect(cardInk(card({}, 1), now, settings, fixedR(1))).toBe(1)
    })

    it('can still go lower', () => {
      expect(cardInk(card({}, 1), now, settings, fixedR(0.5))).toBe(0)
    })

    it.each([2, 3, 4] as const)(
      'the next answer that is not Errei (%s) lifts the cap',
      (rating) => {
        expect(cardInk(card({}, rating), now, settings, fixedR(1))).toBe(4)
      }
    )
  })
})

describe('fading cards (fraca and apagada)', () => {
  it('counts levels 0 and 1 only', () => {
    expect(countFading({ A: 0, B: 1, C: 2, D: 3 })).toBe(2)
    expect(countFading({})).toBe(0)
  })

  it('the search for them is exactly those two levels', () => {
    expect(parseQuery(FADING_QUERY, now).filters.memory.sort()).toEqual([0, 1])
    expect(parseQuery(FADING_QUERY, now).warnings).toEqual([])
  })
})
