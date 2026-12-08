import { describe, expect, it, vi } from 'vitest'
import type { InkLevel } from '../../../core/ink'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

async function openStore(over: Partial<NotePlotApi> = {}) {
  const getMemoryMap = vi.fn(async (): Promise<Record<string, InkLevel>> => ({ N1: 1 }))
  const fake = fakeApi({ getMemoryMap, ...over }, [summary({ space: 'study' })])
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, getMemoryMap, ...fake }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('memory map (tinta) in the window', () => {
  it('starts empty and on the Notas tab asks nothing', async () => {
    const { store, getMemoryMap } = await openStore()
    expect(store.getState().memory).toEqual({})
    await store.getState().refreshMemory()
    expect(getMemoryMap).not.toHaveBeenCalled()
  })

  it('entering the Estudos tab fetches the map', async () => {
    const { store, getMemoryMap } = await openStore()
    store.getState().setTab('study')
    await vi.waitFor(() => expect(store.getState().memory).toEqual({ N1: 1 }))
    expect(getMemoryMap).toHaveBeenCalledTimes(1)
  })

  it('opening straight on Estudos (cards overdue) fetches it too', async () => {
    const { store } = await openStore({
      getStudyStats: async () => ({
        overdue: 1,
        dueToday: 0,
        today: 1,
        new: 0,
        suspended: 0,
        total: 1,
        forecast: [],
        streak: 0,
        reviewsByDay: [],
        lastReviewAt: null,
        daysAway: 3
      })
    })
    expect(store.getState().tab).toBe('study')
    await vi.waitFor(() => expect(store.getState().memory).toEqual({ N1: 1 }))
  })

  it('a change from outside refreshes it', async () => {
    const { store, getMemoryMap, emitBoardChanged } = await openStore()
    store.getState().setTab('study')
    await vi.waitFor(() => expect(getMemoryMap).toHaveBeenCalledTimes(1))
    emitBoardChanged({ notes: [summary({ space: 'study' })], blocks: [], links: [], areas: [] })
    await vi.waitFor(() => expect(getMemoryMap).toHaveBeenCalledTimes(2))
  })

  it('refreshing the study counters refreshes the ink with them', async () => {
    const { store, getMemoryMap } = await openStore()
    store.getState().setTab('study')
    await vi.waitFor(() => expect(getMemoryMap).toHaveBeenCalledTimes(1))
    await store.getState().refreshStudy()
    expect(getMemoryMap).toHaveBeenCalledTimes(2)
  })

  it('answering a card updates the ink without reopening anything', async () => {
    const maps: Record<string, InkLevel>[] = [{ N1: 0 }, {}]
    const getMemoryMap = vi.fn(async () => maps.shift() ?? {})
    const { store } = await openStore({
      getMemoryMap,
      getStudyQueue: vi
        .fn()
        .mockResolvedValueOnce([{ noteId: 'N1', status: 'overdue' }])
        .mockResolvedValueOnce([{ noteId: 'N1', status: 'overdue' }])
        .mockResolvedValue([]),
      getStudyCard: async () => ({ badge: null, preview: [] }),
      readNote: async () => ({ text: 'x', hash: 'h' }),
      reviewCard: async () => summary({ space: 'study' })
    })
    store.getState().setTab('study')
    await vi.waitFor(() => expect(store.getState().memory).toEqual({ N1: 0 }))
    await store.getState().startReview()
    store.getState().reveal()
    await store.getState().answer(3)
    await vi.waitFor(() => expect(store.getState().memory).toEqual({}))
  })

  it('a late answer does not overwrite a newer one', async () => {
    const first = deferred<Record<string, InkLevel>>()
    const second = deferred<Record<string, InkLevel>>()
    const getMemoryMap = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const { store } = await openStore({ getMemoryMap })
    store.setState({ tab: 'study' })
    const a = store.getState().refreshMemory()
    const b = store.getState().refreshMemory()
    second.resolve({ N1: 3 })
    await b
    first.resolve({ N1: 0 })
    await a
    expect(store.getState().memory).toEqual({ N1: 3 })
  })

  it('the map of the previous folder never reaches the new one', async () => {
    const late = deferred<Record<string, InkLevel>>()
    const { store } = await openStore({
      getMemoryMap: vi.fn().mockReturnValueOnce(late.promise).mockResolvedValue({}),
      pickFolder: async () => '/outra'
    })
    store.setState({ tab: 'study' })
    const pending = store.getState().refreshMemory()
    await store.getState().chooseFolder()
    late.resolve({ N1: 0 })
    await pending
    expect(store.getState().memory).toEqual({})
  })

  it('a failure keeps the last map and shows no error: the clock would repeat it every minute', async () => {
    const getMemoryMap = vi
      .fn()
      .mockResolvedValueOnce({ N1: 2 })
      .mockRejectedValue(new Error('sem pasta'))
    const { store } = await openStore({ getMemoryMap })
    store.setState({ tab: 'study' })
    await store.getState().refreshMemory()
    await store.getState().refreshMemory()
    expect(store.getState().memory).toEqual({ N1: 2 })
    expect(store.getState().error).toBeNull()
  })

  it('the toggle turns the ink off and on; on again fetches a fresh map', async () => {
    const { store, getMemoryMap } = await openStore()
    store.setState({ tab: 'study' })
    expect(store.getState().inkEnabled).toBe(true)

    store.getState().setInkEnabled(false)
    expect(store.getState().inkEnabled).toBe(false)
    await store.getState().refreshMemory()
    expect(getMemoryMap).not.toHaveBeenCalled()

    store.getState().setInkEnabled(true)
    await vi.waitFor(() => expect(getMemoryMap).toHaveBeenCalledTimes(1))
  })
})
