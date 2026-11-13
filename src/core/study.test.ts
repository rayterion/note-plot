import { describe, expect, it } from 'vitest'
import type { Review, StudyCardMeta } from './model'
import {
  DEFAULT_STUDY_SETTINGS,
  NO_BLOCK,
  buildQueue,
  cardStatus,
  dayKey,
  formatInterval,
  replay,
  sectionCounts,
  studyDayBounds,
  studyStats,
  type StudyCard
} from './study'
import { FakeScheduler } from './testing/memory'

const scheduler = new FakeScheduler()
const settings = DEFAULT_STUDY_SETTINGS
// Datas no fuso local, como o usuário vive o "dia de estudo".
const at = (d: number, h = 12, m = 0) => new Date(2026, 10, d, h, m)

let seq = 0
function review(
  noteId: string,
  when: Date,
  rating: Review['rating'] = 3,
  over: Partial<Review> = {}
): Review {
  return {
    id: `R${String(++seq).padStart(4, '0')}`,
    noteId,
    at: when.toISOString(),
    rating,
    durationMs: 5000,
    contentHash: 'h',
    installId: 'pc1',
    ...over
  }
}

function card(
  noteId: string,
  reviews: Review[],
  over: Partial<StudyCardMeta> = {},
  extra: Partial<StudyCard> = {}
): StudyCard {
  const meta: StudyCardMeta = {
    id: noteId,
    addedAt: at(1).toISOString(),
    suspended: false,
    buriedUntil: null,
    ...over
  }
  const state = replay(reviews, scheduler, new Date(meta.addedAt))
  const sorted = [...reviews].sort((a, b) => a.at.localeCompare(b.at))
  return {
    noteId,
    categoryIds: [],
    meta,
    state,
    firstReviewAt: sorted[0]?.at ?? null,
    lastReview: sorted.at(-1) ?? null,
    noteHash: 'h',
    ...extra
  }
}

describe('replay', () => {
  it('a card without reviews is new', () => {
    expect(replay([], scheduler, at(1)).phase).toBe('new')
  })

  it('applies reviews in chronological order, whatever order they come in', () => {
    const a = review('N1', at(1), 3)
    const b = review('N1', at(3), 3)
    expect(replay([b, a], scheduler, at(1))).toEqual(replay([a, b], scheduler, at(1)))
    expect(replay([b, a], scheduler, at(1)).reps).toBe(2)
  })

  it('ignores the same review read twice (e.g. two machines compacting)', () => {
    const a = review('N1', at(1), 3)
    expect(replay([a, { ...a }], scheduler, at(1)).reps).toBe(1)
  })

  it('two machines reviewing the same card both count', () => {
    const pc1 = review('N1', at(2), 3, { installId: 'windows' })
    const pc2 = review('N1', at(2, 18), 3, { installId: 'ubuntu' })
    expect(replay([pc2, pc1], scheduler, at(1)).reps).toBe(2)
  })
})

describe('study day (turns at 4h local time)', () => {
  it('after 4h, the day is today 4h → tomorrow 4h', () => {
    expect(studyDayBounds(at(10, 9), 4)).toEqual({ start: at(10, 4), end: at(11, 4) })
  })

  it('before 4h, it still counts as the previous day', () => {
    expect(studyDayBounds(at(10, 2), 4)).toEqual({ start: at(9, 4), end: at(10, 4) })
    expect(dayKey(at(10, 2), 4)).toBe('2026-11-09')
  })
})

describe('cardStatus', () => {
  it('new, due today, overdue, scheduled, suspended and buried', () => {
    const now = at(10)
    expect(cardStatus(card('N', []), now, settings)).toBe('new')
    expect(cardStatus(card('N', [review('N', at(9, 12), 3)]), now, settings)).toBe('due') // +1 d
    expect(cardStatus(card('N', [review('N', at(5), 3)]), now, settings)).toBe('overdue') // venceu dia 6
    expect(cardStatus(card('N', [review('N', at(10), 4)]), now, settings)).toBe('scheduled')
    expect(cardStatus(card('N', [], { suspended: true }), now, settings)).toBe('suspended')
    expect(cardStatus(card('N', [], { buriedUntil: at(11, 4).toISOString() }), now, settings)).toBe(
      'buried'
    )
  })

  it('a burial that already passed no longer hides the card', () => {
    expect(
      cardStatus(card('N', [], { buriedUntil: at(9, 4).toISOString() }), at(10), settings)
    ).toBe('new')
  })
})

describe('buildQueue — selection (noteIds)', () => {
  const now = at(20)
  const cards = () => [
    card('NEW', [], { addedAt: at(3).toISOString() }),
    card('TODAY', [review('TODAY', at(19, 12), 3)]),
    card('LATE-LITTLE', [review('LATE-LITTLE', at(15), 4, { id: 'S1' })]),
    card('LATE-A-LOT', [review('LATE-A-LOT', at(2), 3)]),
    card('FUTURE', [review('FUTURE', at(20), 4)]),
    card('PAUSED', [review('PAUSED', at(2), 3)], { suspended: true }),
    card('BURIED', [review('BURIED', at(2), 3)], { buriedUntil: at(21, 4).toISOString() })
  ]
  const all = ['NEW', 'TODAY', 'LATE-LITTLE', 'LATE-A-LOT', 'FUTURE', 'PAUSED', 'BURIED']

  it('only the selected cards that are due, in the usual order', () => {
    const queue = buildQueue(cards(), now, settings, scheduler, { noteIds: all })
    expect(queue.map((q) => q.noteId)).toEqual(['LATE-A-LOT', 'LATE-LITTLE', 'TODAY'])
  })

  it('new cards stay out: they are not due and have no ink', () => {
    const queue = buildQueue(cards(), now, settings, scheduler, { noteIds: ['NEW', 'TODAY'] })
    expect(queue.map((q) => q.noteId)).toEqual(['TODAY'])
  })

  it('cards not yet due, paused or buried stay out', () => {
    const queue = buildQueue(cards(), now, settings, scheduler, {
      noteIds: ['FUTURE', 'PAUSED', 'BURIED']
    })
    expect(queue).toEqual([])
  })

  it('cards outside the selection stay out; unknown ids are ignored', () => {
    const queue = buildQueue(cards(), now, settings, scheduler, { noteIds: ['TODAY', 'SUMIU'] })
    expect(queue.map((q) => q.noteId)).toEqual(['TODAY'])
  })

  it('the daily review limit applies, as in the review of a block', () => {
    const limited = { ...settings, reviewsPerDay: 2 }
    const queue = buildQueue(cards(), now, limited, scheduler, { noteIds: all })
    expect(queue.map((q) => q.noteId)).toEqual(['LATE-A-LOT', 'LATE-LITTLE'])
  })

  it('an empty selection reviews nothing', () => {
    expect(buildQueue(cards(), now, settings, scheduler, { noteIds: [] })).toEqual([])
  })
})

describe('buildQueue', () => {
  it('order: overdue (least likely remembered first), then due today, then new (oldest first)', () => {
    const now = at(20)
    const cards = [
      card('NEW-B', [], { addedAt: at(3).toISOString() }),
      card('TODAY', [review('TODAY', at(19, 12), 3)]),
      card('LATE-LITTLE', [review('LATE-LITTLE', at(15), 4, { id: 'X1' })]), // +4 d → venceu dia 19
      card('LATE-A-LOT', [review('LATE-A-LOT', at(2), 3)]), // +1 d → venceu dia 3
      card('NEW-A', [], { addedAt: at(2).toISOString() }),
      card('FUTURE', [review('FUTURE', at(20), 4)])
    ]

    const queue = buildQueue(cards, now, settings, scheduler)

    expect(queue.map((q) => q.noteId)).toEqual([
      'LATE-A-LOT',
      'LATE-LITTLE',
      'TODAY',
      'NEW-A',
      'NEW-B'
    ])
    expect(queue.map((q) => q.status)).toEqual(['overdue', 'overdue', 'due', 'new', 'new'])
  })

  it('after 15 days without opening the app, shows everything that piled up and every new note', () => {
    const lastOpen = at(1)
    const cards = [
      ...Array.from({ length: 30 }, (_, i) => card(`OLD${i}`, [review(`OLD${i}`, lastOpen, 3)])),
      ...Array.from({ length: 40 }, (_, i) => card(`NEW${i}`, []))
    ]

    const queue = buildQueue(cards, at(16), settings, scheduler)

    expect(queue).toHaveLength(70)
    expect(queue.filter((q) => q.status === 'overdue')).toHaveLength(30)
    expect(queue.filter((q) => q.status === 'new')).toHaveLength(40)
  })

  it('leaves out suspended and buried cards', () => {
    const queue = buildQueue(
      [
        card('S', [], { suspended: true }),
        card('B', [], { buriedUntil: at(11, 4).toISOString() }),
        card('OK', [])
      ],
      at(10),
      settings,
      scheduler
    )
    expect(queue.map((q) => q.noteId)).toEqual(['OK'])
  })

  it('can be limited to one block (deck)', () => {
    const cards = [
      card('A', [], {}, { categoryIds: ['BIO'] }),
      card('B', [], {}, { categoryIds: ['HIS'] })
    ]
    expect(
      buildQueue(cards, at(10), settings, scheduler, { blockIds: ['BIO'] }).map((q) => q.noteId)
    ).toEqual(['A'])
  })

  it('a card in two blocks is in both decks', () => {
    const cards = [card('A', [], {}, { categoryIds: ['BIO', 'HIS'] })]
    const deck = (blockId: string) =>
      buildQueue(cards, at(10), settings, scheduler, { blockIds: [blockId] }).map((q) => q.noteId)
    expect(deck('BIO')).toEqual(['A'])
    expect(deck('HIS')).toEqual(['A'])
  })

  it('can mix several sections, without repeating a card that is in two of them', () => {
    const cards = [
      card('A', [], {}, { categoryIds: ['BIO', 'HIS'] }),
      card('B', [], {}, { categoryIds: ['HIS'] }),
      card('C', [], {}, { categoryIds: ['GEO'] })
    ]
    const ids = buildQueue(cards, at(10), settings, scheduler, { blockIds: ['BIO', 'HIS'] }).map(
      (q) => q.noteId
    )
    expect(ids).toEqual(['A', 'B'])
  })

  it('NO_BLOCK picks the cards that are in no block', () => {
    const cards = [card('A', [], {}, { categoryIds: ['BIO'] }), card('SOLTA', [])]
    const deck = (blockIds: string[]) =>
      buildQueue(cards, at(10), settings, scheduler, { blockIds }).map((q) => q.noteId)
    expect(deck([NO_BLOCK])).toEqual(['SOLTA'])
    expect(deck([NO_BLOCK, 'BIO'])).toEqual(['A', 'SOLTA'])
  })

  it('an empty list of sections is an empty queue; no list is every card', () => {
    const cards = [card('A', [], {}, { categoryIds: ['BIO'] }), card('B', [])]
    expect(buildQueue(cards, at(10), settings, scheduler, { blockIds: [] })).toEqual([])
    expect(buildQueue(cards, at(10), settings, scheduler)).toHaveLength(2)
  })

  it('keeps the usual order (overdue, today, new) across the mixed sections', () => {
    const cards = [
      card('NOVO', [], {}, { categoryIds: ['BIO'] }),
      card('ATRASADO', [review('ATRASADO', at(1), 3)], {}, { categoryIds: ['HIS'] })
    ]
    const queue = buildQueue(cards, at(10), settings, scheduler, { blockIds: ['BIO', 'HIS'] })
    expect(queue.map((q) => q.noteId)).toEqual(['ATRASADO', 'NOVO'])
  })

  it('no daily limit by default; optional limits cap new cards and reviews', () => {
    const cards = [
      ...Array.from({ length: 5 }, (_, i) => card(`R${i}`, [review(`R${i}`, at(1), 3)])),
      ...Array.from({ length: 5 }, (_, i) => card(`N${i}`, []))
    ]
    expect(buildQueue(cards, at(10), settings, scheduler)).toHaveLength(10)

    const limited = buildQueue(
      cards,
      at(10),
      { ...settings, newPerDay: 2, reviewsPerDay: 3 },
      scheduler
    )
    expect(limited.filter((q) => q.status === 'new')).toHaveLength(2)
    expect(limited.filter((q) => q.status !== 'new')).toHaveLength(3)
  })

  it('limits count what was already done today', () => {
    const cards = [card('N0', [review('N0', at(10, 9), 1)]), card('N1', []), card('N2', [])]
    // N0 foi introduzido hoje (primeira revisão hoje): sobra 1 dos 2 novos permitidos.
    const queue = buildQueue(cards, at(10, 10), { ...settings, newPerDay: 2 }, scheduler)
    expect(queue.filter((q) => q.status === 'new').map((q) => q.noteId)).toEqual(['N1'])
  })
})

describe('sectionCounts', () => {
  it('counts what each section would review now, a card counting in each of its blocks', () => {
    const cards = [
      card('A', [], {}, { categoryIds: ['BIO', 'HIS'] }),
      card('B', [], {}, { categoryIds: ['HIS'] }),
      card('SOLTA', []),
      card('PAUSADA', [], { suspended: true }, { categoryIds: ['GEO'] })
    ]
    expect(sectionCounts(cards, at(10), settings, scheduler)).toEqual({
      BIO: 1,
      HIS: 2,
      GEO: 0,
      [NO_BLOCK]: 1
    })
  })

  it('agrees with the queue of the section, daily limits included', () => {
    const cards = Array.from({ length: 4 }, (_, i) =>
      card(`N${i}`, [], {}, { categoryIds: ['BIO'] })
    )
    const limited = { ...settings, newPerDay: 2 }
    expect(sectionCounts(cards, at(10), limited, scheduler).BIO).toBe(
      buildQueue(cards, at(10), limited, scheduler, { blockIds: ['BIO'] }).length
    )
    expect(sectionCounts(cards, at(10), limited, scheduler).BIO).toBe(2)
  })

  it('no cards, no sections', () => {
    expect(sectionCounts([], at(10), settings, scheduler)).toEqual({})
  })
})

describe('studyStats', () => {
  it('counts pending cards and the days away', () => {
    const cards = [
      card('LATE', [review('LATE', at(2), 3)]),
      card('TODAY', [review('TODAY', at(13, 12), 3)]),
      card('NEW', []),
      card('PAUSED', [], { suspended: true })
    ]
    const reviews = cards.flatMap((c) => (c.lastReview ? [c.lastReview] : []))

    const stats = studyStats(cards, reviews, at(14), settings, scheduler)

    expect(stats).toMatchObject({
      overdue: 1,
      dueToday: 1,
      new: 1,
      suspended: 1,
      total: 4,
      today: 3,
      daysAway: 1
    })
    expect(stats.lastReviewAt).toBe(at(13, 12).toISOString())
  })

  it('"today" counts everything in today\'s session: new cards too', () => {
    const cards = [card('NEW1', []), card('NEW2', []), card('LATER', [review('LATER', at(10), 4)])]
    const stats = studyStats(cards, [], at(10), settings, scheduler)
    expect(stats).toMatchObject({ today: 2, dueToday: 0, new: 2 })
    expect(stats.forecast[0]!.count).toBe(2)
  })

  it('with a daily limit of new cards, only those that enter today count', () => {
    const cards = [card('NEW1', []), card('NEW2', []), card('NEW3', [])]
    const stats = studyStats(cards, [], at(10), { ...settings, newPerDay: 1 }, scheduler)
    expect(stats).toMatchObject({ today: 1, new: 3 })
    expect(stats.forecast[0]!.count).toBe(1)
  })

  it('forecast of the next 7 days (overdue counts today)', () => {
    const cards = [
      card('A', [review('A', at(2), 3)]), // venceu dia 3 → hoje
      card('B', [review('B', at(10), 3)]), // +1 → dia 11
      card('C', [review('C', at(10), 4)]) // +4 → dia 14
    ]
    const stats = studyStats(cards, [], at(10), settings, scheduler)
    expect(stats.forecast.map((f) => f.count)).toEqual([1, 1, 0, 0, 1, 0, 0])
    expect(stats.forecast[0]!.day).toBe('2026-11-10')
  })

  it('streak: consecutive study days with at least one review, ending today or yesterday', () => {
    const reviews = [review('A', at(7)), review('A', at(8)), review('A', at(9)), review('A', at(5))]
    expect(studyStats([], reviews, at(10), settings, scheduler).streak).toBe(3)
    expect(
      studyStats([], [...reviews, review('A', at(10))], at(10), settings, scheduler).streak
    ).toBe(4)
    expect(studyStats([], reviews, at(12), settings, scheduler).streak).toBe(0)
  })

  it('never reviewed: no days away', () => {
    expect(studyStats([card('N', [])], [], at(10), settings, scheduler).daysAway).toBeNull()
  })
})

describe('formatInterval', () => {
  it.each([
    [10 * 60_000, '10 min'],
    [5 * 3_600_000, '5 h'],
    [86_400_000, '1 d'],
    [12 * 86_400_000, '12 d'],
    [65 * 86_400_000, '2,1 m'],
    [400 * 86_400_000, '1,1 a']
  ])('%i ms → %s', (ms, label) => {
    expect(formatInterval(at(10), new Date(at(10).getTime() + ms))).toBe(label)
  })
})
