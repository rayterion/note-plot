import { describe, expect, it, vi } from 'vitest'
import type { QueueItem } from '../../../core/study'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { emptyStats, fakeApi, summary } from './testing'

async function openStore(over: Partial<NotePlotApi> = {}, notes = [summary()]) {
  const fake = fakeApi(over, notes)
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

const preview = [
  { rating: 1 as const, label: '10 min' },
  { rating: 2 as const, label: '1 d' },
  { rating: 3 as const, label: '3 d' },
  { rating: 4 as const, label: '8 d' }
]

/** API com uma fila que encolhe a cada revisão, como o processo principal faz. */
function studyApi(initial: QueueItem[]) {
  let queue = [...initial]
  const reviewed: string[] = []
  return {
    reviewed,
    api: {
      getStudyQueue: vi.fn(async () => [...queue]),
      getStudyCard: vi.fn(async () => ({ badge: null, preview })),
      readNote: vi.fn(async (id: string) => ({ text: `conteúdo de ${id}`, hash: 'h' })),
      reviewCard: vi.fn(async (noteId: string) => {
        reviewed.push(noteId)
        queue = queue.filter((q) => q.noteId !== noteId)
        return summary({ id: noteId, space: 'study' })
      }),
      undoReview: vi.fn(async () => {
        const last = reviewed.pop() ?? null
        if (last) queue = [{ noteId: last, status: 'new' }, ...queue]
        return last
      }),
      buryCard: vi.fn(async (noteId: string) => {
        queue = queue.filter((q) => q.noteId !== noteId)
        return summary({ id: noteId, space: 'study' })
      }),
      suspendCard: vi.fn(async (noteId: string) => {
        queue = queue.filter((q) => q.noteId !== noteId)
        return summary({ id: noteId, space: 'study' })
      })
    } satisfies Partial<NotePlotApi>
  }
}

describe('tabs', () => {
  it('opens on Notas when nothing is overdue', async () => {
    const { store } = await openStore()
    expect(store.getState().tab).toBe('notes')
    expect(store.getState().awayBanner).toBeNull()
  })

  it('opens straight on Estudos, with the summary, when there are overdue cards', async () => {
    const { store } = await openStore({
      getStudyStats: async () => emptyStats({ overdue: 40, new: 47, dueToday: 0, daysAway: 12 })
    })

    expect(store.getState().tab).toBe('study')
    expect(store.getState().awayBanner).toEqual({ daysAway: 12, pending: 87, overdue: 40, new: 47 })
    expect(store.getState().review).toBeNull() // não começa a sessão sozinha
  })

  it('searches in the space of the open tab', async () => {
    const search = vi.fn(async () => ({ results: [], matches: [], total: 0, warnings: [] }))
    const { store } = await openStore({ search })

    await store.getState().setSearchQuery('mitose')
    store.getState().setTab('study')

    await vi.waitFor(() => expect(search).toHaveBeenLastCalledWith('mitose', 'study'))
    expect(search).toHaveBeenCalledWith('mitose', 'notes')
  })

  it('keeps study stats fresh when the folder changes outside', async () => {
    const getStudyStats = vi.fn(async () => emptyStats())
    const { store, emitBoardChanged } = await openStore({ getStudyStats })

    emitBoardChanged({ notes: [], blocks: [], links: [], areas: [] })

    await vi.waitFor(() => expect(getStudyStats).toHaveBeenCalledTimes(2))
    expect(store.getState().studyStats).not.toBeNull()
  })
})

describe('moving notes between tabs', () => {
  it('moves a note to Estudos and tells the user', async () => {
    const setNoteSpace = vi.fn(async () =>
      summary({
        space: 'study',
        study: {
          status: 'new',
          phase: 'new',
          due: '',
          overdueDays: 0,
          changed: false,
          nextIn: null
        }
      })
    )
    const { store } = await openStore({ setNoteSpace })

    await store.getState().moveToSpace('N1', 'study')

    expect(setNoteSpace).toHaveBeenCalledWith('N1', 'study')
    expect(store.getState().notes.N1?.space).toBe('study')
    expect(store.getState().toast?.message).toMatch(/Estudos/)
  })
})

describe('review session', () => {
  it('starts with the first card of the queue, front only', async () => {
    const s = studyApi([
      { noteId: 'A', status: 'overdue' },
      { noteId: 'B', status: 'new' }
    ])
    const { store } = await openStore(s.api)

    await store.getState().startReview()

    expect(store.getState().review).toMatchObject({
      current: { noteId: 'A', text: 'conteúdo de A', preview },
      revealed: false,
      remaining: 2,
      done: 0
    })
  })

  it('an empty queue does not start a session and says so', async () => {
    const { store } = await openStore(studyApi([]).api)

    await store.getState().startReview()

    expect(store.getState().review).toBeNull()
    expect(store.getState().toast?.message).toMatch(/nada para revisar/i)
  })

  it('reveal → answer → next card; the time spent goes with the answer', async () => {
    const s = studyApi([
      { noteId: 'A', status: 'due' },
      { noteId: 'B', status: 'new' }
    ])
    const { store } = await openStore(s.api)
    await store.getState().startReview()

    store.getState().reveal()
    expect(store.getState().review?.revealed).toBe(true)
    await store.getState().answer(3)

    expect(s.api.reviewCard).toHaveBeenCalledWith('A', 3, expect.any(Number))
    expect(store.getState().review).toMatchObject({
      current: { noteId: 'B' },
      revealed: false,
      done: 1,
      remaining: 1
    })
  })

  it('answering before revealing is ignored', async () => {
    const s = studyApi([{ noteId: 'A', status: 'due' }])
    const { store } = await openStore(s.api)
    await store.getState().startReview()

    await store.getState().answer(4)

    expect(s.api.reviewCard).not.toHaveBeenCalled()
  })

  it('a review started from a block asks the queue of that block only', async () => {
    const s = studyApi([{ noteId: 'A', status: 'new' }])
    const { store } = await openStore(s.api)

    await store.getState().startReview('BIO')

    expect(s.api.getStudyQueue).toHaveBeenCalledWith(['BIO'])
    expect(store.getState().review?.blockIds).toEqual(['BIO'])
  })

  it('finishing the queue shows the end of the session', async () => {
    const s = studyApi([{ noteId: 'A', status: 'due' }])
    const { store } = await openStore(s.api)
    await store.getState().startReview()

    store.getState().reveal()
    await store.getState().answer(3)

    expect(store.getState().review).toMatchObject({ current: null, done: 1, remaining: 0 })
  })

  it('undo brings the last card back to its front', async () => {
    const s = studyApi([
      { noteId: 'A', status: 'due' },
      { noteId: 'B', status: 'new' }
    ])
    const { store } = await openStore(s.api)
    await store.getState().startReview()
    store.getState().reveal()
    await store.getState().answer(1)

    await store.getState().undoAnswer()

    expect(store.getState().review).toMatchObject({
      current: { noteId: 'A' },
      revealed: false,
      done: 0
    })
  })

  it('bury and pause move on to the next card', async () => {
    const s = studyApi([
      { noteId: 'A', status: 'due' },
      { noteId: 'B', status: 'new' },
      { noteId: 'C', status: 'new' }
    ])
    const { store } = await openStore(s.api)
    await store.getState().startReview()

    await store.getState().buryCurrent()
    expect(s.api.buryCard).toHaveBeenCalledWith('A')
    expect(store.getState().review?.current?.noteId).toBe('B')

    await store.getState().suspendCurrent()
    expect(s.api.suspendCard).toHaveBeenCalledWith('B', true)
    expect(store.getState().review?.current?.noteId).toBe('C')
  })

  it('ending the session refreshes the stats', async () => {
    const getStudyStats = vi.fn(async () => emptyStats())
    const s = studyApi([{ noteId: 'A', status: 'due' }])
    const { store } = await openStore({ ...s.api, getStudyStats })
    await store.getState().startReview()

    store.getState().endReview()

    expect(store.getState().review).toBeNull()
    await vi.waitFor(() => expect(getStudyStats.mock.calls.length).toBeGreaterThanOrEqual(2))
  })
})

describe('creating in the open tab', () => {
  it('notes and blocks created on the Estudos tab go to the Estudos space', async () => {
    const createNote = vi.fn(async () => summary({ id: 'N2', space: 'study' }))
    const createBlock = vi.fn(async () => ({
      id: 'B',
      name: 'Nova categoria',
      position: { x: 0, y: 0 },
      color: '#000',
      space: 'study' as const
    }))
    const { store } = await openStore({
      createNote,
      createBlock,
      readNote: async () => ({ text: '', hash: 'h' })
    })
    store.getState().setTab('study')

    await store.getState().createNote({ x: 0, y: 0 })
    await store.getState().createBlock({ x: 0, y: 0 })

    expect(createNote).toHaveBeenCalledWith({ position: { x: 0, y: 0 }, space: 'study' })
    expect(createBlock).toHaveBeenCalledWith(expect.objectContaining({ space: 'study' }))
  })
})

describe('study settings screen (store)', () => {
  const defaults = { retention: 0.9, dayStartHour: 4, newPerDay: null, reviewsPerDay: null }

  it('is closed until opened; opening loads the folder settings', async () => {
    const getStudySettings = vi.fn(async () => ({ ...defaults, newPerDay: 20 }))
    const { store } = await openStore({ getStudySettings })
    expect(store.getState().studySettings).toBeNull()

    await store.getState().openStudySettings()

    expect(store.getState().studySettings).toEqual({ ...defaults, newPerDay: 20 })
  })

  it('saving writes the patch, applies the refreshed board, refreshes the stats and closes', async () => {
    const setStudySettings = vi.fn(async (patch: object) => ({
      settings: { ...defaults, ...patch },
      board: {
        notes: [
          summary({
            id: 'N1',
            space: 'study',
            study: {
              status: 'due',
              phase: 'review',
              due: '2026-11-03T12:00:00.000Z',
              overdueDays: 0,
              changed: false,
              nextIn: null
            }
          })
        ],
        blocks: [],
        links: [],
        areas: []
      }
    }))
    const getStudyStats = vi.fn(async () => emptyStats({ dueToday: 1 }))
    const { store } = await openStore({ setStudySettings, getStudyStats })
    await store.getState().openStudySettings()
    getStudyStats.mockClear()

    await store.getState().saveStudySettings({ dayStartHour: 6 })

    expect(setStudySettings).toHaveBeenCalledWith({ dayStartHour: 6 })
    expect(store.getState().notes.N1?.study).toMatchObject({ status: 'due' })
    expect(getStudyStats).toHaveBeenCalled()
    expect(store.getState().studyStats?.dueToday).toBe(1)
    expect(store.getState().studySettings).toBeNull()
    expect(store.getState().toast?.message).toBe('Configurações de estudo salvas')
  })

  it('a refused save keeps the screen open and shows why', async () => {
    const { store } = await openStore({
      setStudySettings: async () => {
        throw new Error('Retenção deve ficar entre 70% e 99%')
      }
    })
    await store.getState().openStudySettings()

    await store.getState().saveStudySettings({ retention: 0.5 })

    expect(store.getState().studySettings).toEqual(defaults)
    expect(store.getState().error).toMatch(/retenção/i)
  })

  it('closing discards it', async () => {
    const { store } = await openStore()
    await store.getState().openStudySettings()
    store.getState().closeStudySettings()
    expect(store.getState().studySettings).toBeNull()
  })
})
