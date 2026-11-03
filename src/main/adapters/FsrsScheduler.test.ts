import { describe, expect, it } from 'vitest'
import type { CardState, Rating } from '../../core/model'
import { replay } from '../../core/study'
import { FsrsScheduler, MAX_INTERVAL_DAYS } from './FsrsScheduler'

const now = new Date(2026, 10, 3, 10)
const DAY = 86_400_000
const days = (s: CardState, from: Date) => (Date.parse(s.due) - from.getTime()) / DAY

/** Responde sempre na data marcada, como quem revisa em dia. */
function progression(scheduler: FsrsScheduler, ratings: Rating[]): number[] {
  let at = now
  let state = scheduler.empty(now)
  const out: number[] = []
  for (const r of ratings) {
    state = scheduler.next(state, r, at)
    out.push(Math.round(days(state, at)))
    at = new Date(state.due)
  }
  return out
}

describe('FsrsScheduler (ts-fsrs) — intervals for lasting memory', () => {
  const scheduler = new FsrsScheduler(0.9)

  it('a new card starts as new, due now', () => {
    expect(scheduler.empty(now)).toMatchObject({ phase: 'new', reps: 0, due: now.toISOString() })
  })

  it('never schedules a review for the same day: every first answer is at least a day away', () => {
    for (const r of [1, 2, 3, 4] as Rating[]) {
      expect(days(scheduler.next(scheduler.empty(now), r, now), now)).toBeGreaterThanOrEqual(1)
    }
  })

  it('first intervals: Errei 1 d < Difícil < Bom < Fácil', () => {
    const first = ([1, 2, 3, 4] as Rating[]).map((r) =>
      days(scheduler.next(scheduler.empty(now), r, now), now)
    )
    expect(first[0]).toBe(1)
    expect(first).toEqual([...first].sort((a, b) => a - b))
    expect(first[2]).toBeGreaterThanOrEqual(2)
  })

  it('remembering keeps expanding the interval (days → weeks → months)', () => {
    const goods = progression(scheduler, [3, 3, 3, 3, 3])
    for (let i = 1; i < goods.length; i++) expect(goods[i]!).toBeGreaterThan(goods[i - 1]!)
    expect(goods[2]!).toBeGreaterThan(30)
  })

  it('forgetting a learned card brings it back the next day (not days later)', () => {
    let at = now
    let state = scheduler.empty(now)
    for (const r of [3, 3, 3] as Rating[]) {
      state = scheduler.next(state, r, at)
      at = new Date(state.due)
    }
    const lapse = scheduler.next(state, 1, at)
    expect(days(lapse, at)).toBe(1)
    expect(lapse.lapses).toBe(1)
  })

  it(`no interval goes beyond ${MAX_INTERVAL_DAYS} days: every card comes back at least once a year`, () => {
    const easy = progression(scheduler, [4, 4, 4, 4, 4, 4])
    expect(Math.max(...easy)).toBeLessThanOrEqual(MAX_INTERVAL_DAYS)
  })

  it('cards go straight to review (no minute-long learning steps)', () => {
    expect(scheduler.next(scheduler.empty(now), 3, now).phase).toBe('review')
  })

  it('is deterministic: the same history gives the same state (two machines agree)', () => {
    const history = [
      { at: now, rating: 3 as const },
      { at: new Date(now.getTime() + 3 * DAY), rating: 3 as const },
      { at: new Date(now.getTime() + 20 * DAY), rating: 2 as const }
    ].map((h, i) => ({
      id: `R${i}`,
      noteId: 'N',
      at: h.at.toISOString(),
      rating: h.rating,
      durationMs: 1,
      contentHash: 'h',
      installId: i % 2 ? 'windows' : 'ubuntu'
    }))

    expect(replay(history, new FsrsScheduler(0.9), now)).toEqual(
      replay([...history].reverse(), new FsrsScheduler(0.9), now)
    )
  })

  it('the chance of remembering drops as time passes; new cards have none', () => {
    const learned = scheduler.next(scheduler.empty(now), 4, now)
    const soon = scheduler.retrievability(learned, new Date(now.getTime() + DAY))
    const late = scheduler.retrievability(learned, new Date(now.getTime() + 60 * DAY))

    expect(scheduler.retrievability(scheduler.empty(now), now)).toBe(0)
    expect(soon).toBeGreaterThan(late)
    expect(late).toBeGreaterThan(0)
  })

  it('higher desired retention means shorter intervals', () => {
    const base = (r: number) => new FsrsScheduler(r).next(new FsrsScheduler(r).empty(now), 3, now)
    expect(Date.parse(base(0.97).due)).toBeLessThan(Date.parse(base(0.8).due))
  })
})
