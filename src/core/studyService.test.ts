import { beforeEach, describe, expect, it } from 'vitest'
import type { NoteView } from './board'
import { contentHash } from './hash'
import { createStudy, type StudyDeps } from './studyService'
import { FakeScheduler, memoryStudy } from './testing/memory'

const DAY = 86_400_000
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
