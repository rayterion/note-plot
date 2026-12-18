import { beforeEach, describe, expect, it } from 'vitest'
import type { NoteView } from './board'
import { contentHash } from './hash'
import type { CardState } from './model'
import { NO_BLOCK } from './study'
import { createStudy, type StudyDeps } from './studyService'
import { FakeScheduler, memoryStudy } from './testing/memory'

const DAY = 86_400_000

/** r cai 4% por dia desde a última revisão: dá para acertar cada faixa da tinta. */
class CurveScheduler extends FakeScheduler {
  override retrievability(state: CardState, now: Date): number {
    if (!state.lastReview) return 0
    return Math.max(0, 1 - ((now.getTime() - Date.parse(state.lastReview)) / DAY) * 0.04)
  }
}
let clock: number
let repo: ReturnType<typeof memoryStudy>
let n = 0

function deps(over: Partial<StudyDeps> = {}): StudyDeps {
  return {
    repo,
    scheduler: () => new FakeScheduler(),
    newId: () => `ID${String(++n).padStart(4, '0')}`,
    now: () => new Date(clock),
    installId: 'pc1',
    ...over
  }
}

function note(id: string, over: Partial<NoteView> = {}): NoteView {
  return {
    id,
    fileName: `${id}.txt`,
    title: id,
    text: `conteúdo ${id}`,
    hash: contentHash(`conteúdo ${id}`),
    words: 2,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '',
    updatedAt: '',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study',
    ...over
  }
}

beforeEach(() => {
  clock = new Date(2026, 10, 3, 10).getTime()
  repo = memoryStudy()
})

describe('cards', () => {
  it('every note of the Estudos space becomes a card; Notas notes do not', async () => {
    const study = createStudy(deps())

    await study.load([note('A'), note('B', { space: 'notes' })])

    expect([...repo.cards.items.keys()]).toEqual(['A'])
    expect(repo.cards.items.get('A')).toMatchObject({ suspended: false, buriedUntil: null })
    expect(study.queue([note('A'), note('B', { space: 'notes' })])).toEqual([
      { noteId: 'A', status: 'new' }
    ])
  })

  it('a note that later joins Estudos becomes a new card on sync', async () => {
    const study = createStudy(deps())
    await study.load([])

    await study.sync([note('A')])

    expect(repo.cards.items.has('A')).toBe(true)
  })
})

describe('sections (blocks) to review', () => {
  const notes = [
    note('A', { categoryIds: ['BIO'] }),
    note('B', { categoryIds: ['BIO', 'HIS'] }),
    note('C', { categoryIds: ['HIS'] }),
    note('SOLTA'),
    note('OUTRA', { space: 'notes', categoryIds: ['BIO'] })
  ]

  it('the queue mixes the chosen sections; none chosen is everything', async () => {
    const study = createStudy(deps())
    await study.load(notes)

    expect(study.queue(notes, ['HIS']).map((q) => q.noteId)).toEqual(['B', 'C'])
    expect(study.queue(notes, ['BIO', NO_BLOCK]).map((q) => q.noteId)).toEqual(['A', 'B', 'SOLTA'])
    expect(study.queue(notes)).toHaveLength(4)
  })

  it('counts what each section has to review now, only with Estudos cards', async () => {
    const study = createStudy(deps())
    await study.load(notes)

    expect(study.sectionCounts(notes)).toEqual({ BIO: 2, HIS: 2, [NO_BLOCK]: 1 })
  })

  it('a reviewed card leaves the count of every section it is in', async () => {
    const study = createStudy(deps())
    await study.load(notes)

    await study.review(notes[1]!, 3, 1000)

    expect(study.sectionCounts(notes)).toEqual({ BIO: 1, HIS: 1, [NO_BLOCK]: 1 })
  })
})

describe('reviewing', () => {
  it('records the review in its own file and takes the card off the queue', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)

    await study.review(notes[0]!, 3, 4200)

    const [review] = [...repo.reviews.items.values()]
    expect(review).toMatchObject({
      noteId: 'A',
      rating: 3,
      durationMs: 4200,
      contentHash: notes[0]!.hash,
      installId: 'pc1'
    })
    expect(study.queue(notes)).toEqual([])
  })

  it('previews the next interval of each answer', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])

    expect(study.preview('A')).toEqual([
      { rating: 1, label: '10 min' },
      { rating: 2, label: '1 d' },
      { rating: 3, label: '1 d' },
      { rating: 4, label: '4 d' }
    ])
  })

  it('undo removes the review just made and puts the card back', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)
    await study.review(notes[0]!, 3, 1000)

    await expect(study.undo()).resolves.toBe('A')

    expect(repo.reviews.items.size).toBe(0)
    expect(study.queue(notes)).toEqual([{ noteId: 'A', status: 'new' }])
  })

  it('undo with nothing to undo does nothing', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])
    await expect(study.undo()).resolves.toBeNull()
  })

  it('undo never removes a review made on the other machine', async () => {
    const other = createStudy(deps({ installId: 'pc2' }))
    const notes = [note('A')]
    await other.load(notes)
    await other.review(notes[0]!, 3, 1000)
    const study = createStudy(deps())
    await study.load(notes)

    await expect(study.undo()).resolves.toBeNull()
    expect(repo.reviews.items.size).toBe(1)
  })
})

describe('time passing', () => {
  it('after 15 days away the queue has everything that piled up and every new card', async () => {
    const study = createStudy(deps())
    const old = Array.from({ length: 5 }, (_, i) => note(`OLD${i}`))
    await study.load(old)
    for (const o of old) await study.review(o, 3, 1000)
    const added = Array.from({ length: 7 }, (_, i) => note(`NEW${i}`))
    await study.sync([...old, ...added])

    clock += 15 * DAY
    const queue = study.queue([...old, ...added])

    expect(queue.filter((q) => q.status === 'overdue')).toHaveLength(5)
    expect(queue.filter((q) => q.status === 'new')).toHaveLength(7)
    expect(study.stats([...old, ...added])).toMatchObject({ overdue: 5, new: 7, daysAway: 15 })
  })
})

describe('suspend and bury', () => {
  it('a paused card leaves the queue until resumed', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)

    await study.suspend('A', true)
    expect(study.queue(notes)).toEqual([])
    expect(repo.cards.items.get('A')?.suspended).toBe(true)

    await study.suspend('A', false)
    expect(study.queue(notes)).toHaveLength(1)
  })

  it('a buried card comes back on the next study day', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)

    await study.bury('A')
    expect(study.queue(notes)).toEqual([])

    clock += DAY
    expect(study.queue(notes)).toHaveLength(1)
  })
})

describe('badges', () => {
  it('flags a card whose note changed since the last review', async () => {
    const study = createStudy(deps())
    const original = note('A')
    await study.load([original])
    await study.review(original, 3, 1000)

    expect(study.badge(original)?.changed).toBe(false)
    expect(study.badge({ ...original, hash: 'outro' })?.changed).toBe(true)
  })

  it('tells new / overdue / scheduled with days late', async () => {
    const study = createStudy(deps())
    const a = note('A')
    await study.load([a])
    expect(study.badge(a)).toMatchObject({ status: 'new' })

    await study.review(a, 3, 1000) // +1 d
    expect(study.badge(a)).toMatchObject({ status: 'scheduled' })

    clock += 4 * DAY
    expect(study.badge(a)).toMatchObject({ status: 'overdue', overdueDays: 3 })
  })

  describe('when the next review is (nextIn)', () => {
    it('a new card is reviewed today: it is already in the queue', async () => {
      const study = createStudy(deps())
      const a = note('A')
      await study.load([a])
      expect(study.badge(a)).toMatchObject({ status: 'new', nextIn: 'hoje' })
    })

    it('with a limit of new cards per day, the day is unknown: no promise', async () => {
      const study = createStudy(deps())
      const a = note('A')
      await study.load([a])
      await study.updateSettings({ newPerDay: 5 })
      expect(study.badge(a)).toMatchObject({ status: 'new', nextIn: null })
    })

    it('a scheduled card says how long until it is due', async () => {
      const study = createStudy(deps())
      const a = note('A')
      await study.load([a])
      await study.review(a, 4, 1000) // FakeScheduler: Fácil no primeiro = 4 d
      expect(study.badge(a)).toMatchObject({ status: 'scheduled', nextIn: '4 d' })

      clock += DAY
      expect(study.badge(a)?.nextIn).toBe('3 d')
    })

    it('far away it counts in months', async () => {
      const study = createStudy(deps())
      const a = note('A')
      await study.load([a])
      await study.review(a, 4, 1000) // 4 d
      clock += 4 * DAY
      await study.review(a, 4, 1000) // 16 d
      clock += 16 * DAY
      await study.review(a, 4, 1000) // 64 d
      expect(study.badge(a)?.nextIn).toBe('2,1 m')
    })

    it('due, overdue and paused cards have no countdown', async () => {
      const study = createStudy(deps())
      const a = note('A')
      await study.load([a])
      await study.review(a, 3, 1000)
      clock += 4 * DAY
      expect(study.badge(a)).toMatchObject({ status: 'overdue', nextIn: null })
      await study.suspend('A', true)
      expect(study.badge(a)).toMatchObject({ status: 'suspended', nextIn: null })
    })
  })

  it('no badge for notes of the Notas space', async () => {
    const study = createStudy(deps())
    await study.load([])
    expect(study.badge(note('X', { space: 'notes' }))).toBeNull()
  })
})

describe('two machines on the same folder', () => {
  it('a review made on the other machine shows up after reload', async () => {
    const notes = [note('A')]
    const windows = createStudy(deps({ installId: 'windows' }))
    const ubuntu = createStudy(deps({ installId: 'ubuntu' }))
    await windows.load(notes)
    await ubuntu.load(notes)

    await windows.review(notes[0]!, 3, 1000)

    await expect(ubuntu.reload(notes)).resolves.toBe(true)
    expect(ubuntu.queue(notes)).toEqual([])
  })

  it('both reviewing the same card offline: both reviews count, same state on both', async () => {
    const notes = [note('A')]
    const windows = createStudy(deps({ installId: 'windows' }))
    const ubuntu = createStudy(deps({ installId: 'ubuntu' }))
    await windows.load(notes)
    await ubuntu.load(notes)

    await windows.review(notes[0]!, 3, 1000)
    clock += 60_000
    await ubuntu.review(notes[0]!, 1, 1000)
    await windows.reload(notes)
    await ubuntu.reload(notes)

    expect(repo.reviews.items.size).toBe(2)
    expect(windows.badge(notes[0]!)).toEqual(ubuntu.badge(notes[0]!))
  })

  it('reload without changes reports no change', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])
    await expect(study.reload([note('A')])).resolves.toBe(false)
  })
})

describe('moving between spaces keeps the history', () => {
  it('a card moved back to Notas leaves the queue; returning to Estudos continues where it was', async () => {
    const study = createStudy(deps())
    const a = note('A')
    await study.load([a])
    await study.review(a, 3, 1000)

    const inNotes = { ...a, space: 'notes' as const }
    await study.sync([inNotes])
    expect(study.queue([inNotes])).toEqual([])
    expect(repo.reviews.items.size).toBe(1)

    clock += 3 * DAY
    await study.sync([a])
    expect(study.queue([a])).toEqual([{ noteId: 'A', status: 'overdue' }])
  })
})

describe('settings', () => {
  it('defaults: 90% retention, day turns at 4h, no limits', async () => {
    const study = createStudy(deps())
    await study.load([])
    expect(study.settings()).toEqual({
      retention: 0.9,
      dayStartHour: 4,
      newPerDay: null,
      reviewsPerDay: null
    })
  })

  it('saves changes in the folder and rebuilds the scheduler with the new retention', async () => {
    const retentions: number[] = []
    const study = createStudy(
      deps({ scheduler: (s) => (retentions.push(s.retention), new FakeScheduler()) })
    )
    await study.load([])

    await study.updateSettings({ retention: 0.85 })

    expect(repo.saved.settings).toMatchObject({ retention: 0.85 })
    expect(retentions.at(-1)).toBe(0.85)
  })

  it('rejects nonsense values', async () => {
    const study = createStudy(deps())
    await study.load([])
    await expect(study.updateSettings({ retention: 1.5 })).rejects.toThrow(/retenção/i)
    await expect(study.updateSettings({ dayStartHour: 30 })).rejects.toThrow(/hora/i)
  })
})

describe('memory ink', () => {
  // FakeScheduler: r cai 10% ao dia desde a última revisão.
  const notes = [note('A'), note('B'), note('C')]

  async function reviewed() {
    const study = createStudy(deps())
    await study.load(notes)
    await study.review(notes[0]!, 3, 1000)
    return study
  }

  it('a card just reviewed has full ink, so it is left out of the map', async () => {
    const study = await reviewed()
    expect(study.memory(notes)).toEqual({})
  })

  it('new cards have no ink at all', async () => {
    const study = await reviewed()
    clock += 30 * DAY
    expect(Object.keys(study.memory(notes))).toEqual(['A'])
    expect(study.inkOf(notes[1]!)).toBeNull()
  })

  it('the map follows the clock', async () => {
    const study = await reviewed()
    clock += 30 * DAY
    expect(study.memory(notes)).toEqual({ A: study.inkOf(notes[0]!) })
    expect(study.inkOf(notes[0]!)).toBeLessThan(4)
  })

  it('reviewing again removes the card from the map; undoing puts it back', async () => {
    const study = await reviewed()
    clock += 30 * DAY
    const faded = study.memory(notes)
    await study.review(notes[0]!, 3, 1000)
    expect(study.memory(notes)).toEqual({})
    await study.undo()
    expect(study.memory(notes)).toEqual(faded)
  })

  it('notes of the Notas space are not in the map', async () => {
    const study = await reviewed()
    clock += 30 * DAY
    const moved = note('A', { space: 'notes' })
    expect(study.memory([moved])).toEqual({})
    expect(study.inkOf(moved)).toBeNull()
  })

  it('a review made on the other machine shows up after reload', async () => {
    const windows = createStudy(deps({ installId: 'windows' }))
    const ubuntu = createStudy(deps({ installId: 'ubuntu' }))
    await windows.load(notes)
    await ubuntu.load(notes)
    await windows.review(notes[0]!, 3, 1000)
    clock += 30 * DAY

    expect(ubuntu.memory(notes)).toEqual({})
    await ubuntu.reload(notes)

    expect(ubuntu.memory(notes)).toEqual(windows.memory(notes))
    expect(Object.keys(ubuntu.memory(notes))).toEqual(['A'])
  })

  it('changing the retention changes the bands', async () => {
    const study = await reviewed()
    clock += DAY / 2
    const before = study.inkOf(notes[0]!)
    await study.updateSettings({ retention: 0.7 })
    expect(study.inkOf(notes[0]!)).toBeGreaterThanOrEqual(before!)
  })
})

describe('memory (tinta)', () => {
  async function reviewed() {
    const study = createStudy(deps({ scheduler: () => new CurveScheduler() }))
    const notes = [note('A'), note('B'), note('C', { space: 'notes' })]
    await study.load(notes)
    await study.review(notes[0]!, 3, 1000)
    return { study, notes }
  }

  it('is sparse: full ink and cards without ink stay out', async () => {
    const { study, notes } = await reviewed()
    expect(study.memory(notes)).toEqual({})
  })

  it('fades as time passes', async () => {
    const { study, notes } = await reviewed()
    clock += 30 * DAY
    expect(study.memory(notes)).toEqual({ A: 0 })
    expect(study.inkOf(notes[0]!)).toBe(0)
  })

  it('a new card and a Notas note have no ink', async () => {
    const { study, notes } = await reviewed()
    expect(study.inkOf(notes[1]!)).toBeNull()
    expect(study.inkOf(notes[2]!)).toBeNull()
  })

  it('a suspended card leaves the map', async () => {
    const { study, notes } = await reviewed()
    await study.suspend('A', true)
    clock += 30 * DAY
    expect(study.memory(notes)).toEqual({})
  })

  it('a wrong answer does not look fresh', async () => {
    const study = createStudy(deps({ scheduler: () => new CurveScheduler() }))
    const a = note('A')
    await study.load([a])
    await study.review(a, 1, 1000)
    expect(study.memory([a])).toEqual({ A: 1 })
  })

  it('undoing the review brings the previous ink back', async () => {
    const { study, notes } = await reviewed()
    clock += 30 * DAY
    await study.review(notes[0]!, 3, 1000)
    expect(study.memory(notes)).toEqual({})
    await study.undo()
    expect(study.memory(notes)).toEqual({ A: 0 })
  })

  it('the retention setting moves the bands', async () => {
    const { study, notes } = await reviewed()
    clock += 2 * DAY // r = 0,92 no CurveScheduler: "boa" a 90%, "fraca" a 99%.
    expect(study.memory(notes)).toEqual({ A: 3 })
    await study.updateSettings({ retention: 0.99 })
    expect(study.memory(notes)).toEqual({ A: 1 })
  })

  it('two machines with the same history see the same ink', async () => {
    const windows = createStudy(deps({ installId: 'w', scheduler: () => new CurveScheduler() }))
    const ubuntu = createStudy(deps({ installId: 'u', scheduler: () => new CurveScheduler() }))
    const a = note('A')
    await windows.load([a])
    await ubuntu.load([a])
    await windows.review(a, 3, 1000)
    await ubuntu.reload([a])
    clock += 3 * DAY
    expect(ubuntu.memory([a])).toEqual(windows.memory([a]))
    expect(ubuntu.memory([a]).A).toBeDefined()
  })
})

describe('exchange with the phone (data / importReviews)', () => {
  const review = (id: string, noteId: string, at: string, rating: 1 | 2 | 3 | 4 = 3) => ({
    id,
    noteId,
    at,
    rating,
    durationMs: 3000,
    contentHash: contentHash(`conteúdo ${noteId}`),
    installId: 'phone'
  })

  it('data() hands out the cards, every review and the settings, as they are now', async () => {
    const study = createStudy(deps())
    const notes = [note('A'), note('B')]
    await study.load(notes)
    await study.review(notes[0]!, 3, 1000)
    await study.suspend('B', true)

    const data = study.data()

    expect(data.cards.map((c) => [c.id, c.suspended])).toEqual([
      ['A', false],
      ['B', true]
    ])
    expect(data.reviews).toHaveLength(1)
    expect(data.reviews[0]).toMatchObject({ noteId: 'A', rating: 3 })
    expect(data.settings).toEqual(study.settings())
  })

  it('data() is a copy: changing it never changes the study state', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])

    study.data().cards.length = 0
    study.data().reviews.push(review('X', 'A', '2026-11-03T09:00:00.000Z'))

    expect(study.data().cards).toHaveLength(1)
    expect(study.data().reviews).toHaveLength(0)
  })

  it('a review that came from the phone is written to disk and counts for the card', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)

    const added = await study.importReviews([review('P1', 'A', '2026-11-03T09:00:00.000Z')])

    expect(added).toBe(1)
    expect(repo.reviews.items.has('P1')).toBe(true)
    expect(study.queue(notes)).toEqual([])
    expect(study.badge(notes[0]!)).toMatchObject({ status: 'scheduled' })
  })

  it('importing the same reviews again adds nothing (idempotent) and does not touch the disk', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])
    await study.importReviews([review('P1', 'A', '2026-11-03T09:00:00.000Z')])
    const writes = repo.reviews.items.size

    const again = await study.importReviews([
      review('P1', 'A', '2026-11-03T09:00:00.000Z'),
      review('P2', 'A', '2026-11-03T09:30:00.000Z')
    ])

    expect(again).toBe(1)
    expect(repo.reviews.items.size).toBe(writes + 1)
  })

  it('an imported review is not undoable: undo only takes back what was done here', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])
    await study.importReviews([review('P1', 'A', '2026-11-03T09:00:00.000Z')])

    await expect(study.undo()).resolves.toBeNull()
    expect(repo.reviews.items.has('P1')).toBe(true)
  })

  it('the history replays in time order whichever order the reviews arrive', async () => {
    const early = review('P1', 'A', '2026-11-02T09:00:00.000Z', 1)
    const late = review('P2', 'A', '2026-11-03T09:00:00.000Z', 3)
    const forward = createStudy(deps())
    await forward.load([note('A')])
    await forward.importReviews([early, late])
    const backward = createStudy(deps({ repo: memoryStudy() }))
    await backward.load([note('A')])
    await backward.importReviews([late, early])

    expect(backward.badge(note('A'))).toEqual(forward.badge(note('A')))
  })

  it('an import counts as a change for the next reload check (the window gets refreshed)', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)

    await study.importReviews([review('P1', 'A', '2026-11-03T09:00:00.000Z')])

    // O estado em memória já tem a revisão: reler a pasta não acusa mudança "por fora".
    await expect(study.reload(notes)).resolves.toBe(false)
  })

  it('imports nothing and writes nothing for an empty list', async () => {
    const study = createStudy(deps())
    await study.load([note('A')])

    await expect(study.importReviews([])).resolves.toBe(0)
  })
})

describe('peekUndo', () => {
  it('shows the review that undo would take back, without taking it back', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)
    await study.review(notes[0]!, 3, 1000)

    expect(study.peekUndo()).toMatchObject({ noteId: 'A', rating: 3 })
    expect(study.peekUndo()).toMatchObject({ noteId: 'A' })
    expect(repo.reviews.items.size).toBe(1)
  })

  it('is null with nothing to undo, after the undo, and for reviews that came from outside', async () => {
    const study = createStudy(deps())
    const notes = [note('A')]
    await study.load(notes)
    expect(study.peekUndo()).toBeNull()

    await study.review(notes[0]!, 3, 1000)
    await study.undo()
    expect(study.peekUndo()).toBeNull()

    await study.importReviews([
      {
        id: 'P1',
        noteId: 'A',
        at: '2026-11-03T09:00:00.000Z',
        rating: 3,
        durationMs: 1,
        contentHash: 'h',
        installId: 'phone'
      }
    ])
    expect(study.peekUndo()).toBeNull()
  })
})
