import { describe, expect, it } from 'vitest'
import { replay } from '../../core/study'
import { FsrsScheduler } from './FsrsScheduler'

const now = new Date(2026, 10, 3, 10)
const DAY = 86_400_000

describe('FsrsScheduler (ts-fsrs)', () => {
  const scheduler = new FsrsScheduler(0.9)

  it('a new card starts as new, due now', () => {
    expect(scheduler.empty(now)).toMatchObject({ phase: 'new', reps: 0, due: now.toISOString() })
  })

  it('"Bom" on a new card goes to learning in minutes; "Fácil" jumps days ahead', () => {
    const good = scheduler.next(scheduler.empty(now), 3, now)
    const easy = scheduler.next(scheduler.empty(now), 4, now)

    expect(good.phase).toBe('learning')
    expect(Date.parse(good.due) - now.getTime()).toBeLessThan(60 * 60_000)
    expect(easy.phase).toBe('review')
    expect(Date.parse(easy.due) - now.getTime()).toBeGreaterThan(DAY)
  })

  it('"Errei" brings the card back sooner than "Bom"', () => {
    const base = scheduler.next(scheduler.empty(now), 4, now)
    const later = new Date(Date.parse(base.due))
    const again = scheduler.next(base, 1, later)
    const good = scheduler.next(base, 3, later)

    expect(Date.parse(again.due)).toBeLessThan(Date.parse(good.due))
    expect(again.lapses).toBe(1)
  })

  it('is deterministic: the same history gives the same state (two machines agree)', () => {
    const history = [
      { at: now, rating: 3 as const },
      { at: new Date(now.getTime() + 10 * 60_000), rating: 3 as const },
      { at: new Date(now.getTime() + 3 * DAY), rating: 2 as const }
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
    const base = (r: number) => new FsrsScheduler(r).next(new FsrsScheduler(r).empty(now), 4, now)
    expect(Date.parse(base(0.95).due)).toBeLessThan(Date.parse(base(0.8).due))
  })
})
