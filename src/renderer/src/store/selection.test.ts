import { describe, expect, it, vi } from 'vitest'
import type { QueueItem } from '../../../core/study'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const notes = ['A', 'B', 'C'].map((id) => summary({ id, space: 'study' }))

/** Processo principal falso: a fila da seleção encolhe a cada revisão, como o de verdade. */
function selectionApi(due: string[]) {
  let pending = [...due]
  const reviewed: string[] = []
  const api = {
    getStudySelection: vi.fn(async (ids: string[]) =>
      pending
        .filter((id) => ids.includes(id))
        .map((noteId): QueueItem => ({ noteId, status: 'overdue' }))
    ),
    getStudyCard: vi.fn(async () => ({ badge: null, preview: [] })),
    readNote: vi.fn(async (id: string) => ({ text: `conteúdo de ${id}`, hash: 'h' })),
    reviewCard: vi.fn(async (noteId: string) => {
      reviewed.push(noteId)
      pending = pending.filter((id) => id !== noteId)
      return summary({ id: noteId, space: 'study' })
    }),
    undoReview: vi.fn(async () => {
      const last = reviewed.pop() ?? null
      if (last) pending = [last, ...pending]
      return last
    })
  } satisfies Partial<NotePlotApi>
  return { api, reviewed, drop: (id: string) => (pending = pending.filter((p) => p !== id)) }
}

async function openStore(over: Partial<NotePlotApi> = {}) {
  const fake = fakeApi(over, notes)
  const store = createBoardStore(fake.api)
  await store.getState().init()
  store.getState().setTab('study')
  return { store, ...fake }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('selection in the Estudos tab', () => {
  it('two or more cards get the count of those due', async () => {
    const { api } = selectionApi(['A'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B', 'C'])
    expect(store.getState().selection).toEqual(['A', 'B', 'C'])
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(1))
    expect(api.getStudySelection).toHaveBeenCalledWith(['A', 'B', 'C'])
  })

  it('one card alone is not a selection to review', async () => {
    const { api } = selectionApi(['A'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A'])
    expect(store.getState().selectionDue).toBeNull()
    expect(api.getStudySelection).not.toHaveBeenCalled()
  })

  it('the same selection again asks nothing', async () => {
    const { api } = selectionApi(['A'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(1))
    store.getState().setSelection(['B', 'A'])
    expect(api.getStudySelection).toHaveBeenCalledTimes(1)
  })

  it('a late count does not overwrite the newer selection', async () => {
    const late = deferred<QueueItem[]>()
    const getStudySelection = vi
      .fn()
      .mockReturnValueOnce(late.promise)
      .mockResolvedValue([
        { noteId: 'B', status: 'due' },
        { noteId: 'C', status: 'due' }
      ])
    const { store } = await openStore({ getStudySelection })
    store.getState().setSelection(['A', 'B'])
    store.getState().setSelection(['B', 'C'])
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(2))
    late.resolve([])
    await late.promise
    expect(store.getState().selectionDue).toBe(2)
  })

  it('the Notas tab has no selection to review; switching tabs clears it', async () => {
    const { api } = selectionApi(['A'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(1))
    store.getState().setTab('notes')
    expect(store.getState().selection).toEqual([])
    expect(store.getState().selectionDue).toBeNull()

    // Na aba Notas a seleção existe (serve às ações em lote), mas não há vencidos para contar.
    api.getStudySelection.mockClear()
    store.getState().setSelection(['A', 'B'])
    expect(store.getState().selection).toEqual(['A', 'B'])
    expect(store.getState().selectionDue).toBeNull()
    expect(api.getStudySelection).not.toHaveBeenCalled()
  })

  it('reviewing the selection shows each due card once, then ends', async () => {
    const { api, reviewed } = selectionApi(['B', 'A'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B', 'C'])
    await store.getState().startSelectionReview()
    expect(store.getState().review).toMatchObject({ noteIds: ['A', 'B', 'C'], remaining: 2 })

    for (const expected of ['B', 'A']) {
      expect(store.getState().review?.current?.noteId).toBe(expected)
      store.getState().reveal()
      await store.getState().answer(3)
    }
    expect(store.getState().review?.current).toBeNull()
    expect(reviewed).toEqual(['B', 'A'])
  })

  it('undo brings the card back into the same session', async () => {
    const { api } = selectionApi(['A', 'B'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await store.getState().startSelectionReview()
    store.getState().reveal()
    await store.getState().answer(3)
    expect(store.getState().review?.current?.noteId).toBe('B')

    await store.getState().undoAnswer()

    expect(store.getState().review?.current?.noteId).toBe('A')
    expect(store.getState().review?.remaining).toBe(2)
  })

  it('a card that stops being due during the session (other machine) is skipped', async () => {
    const { api, drop } = selectionApi(['A', 'B'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await store.getState().startSelectionReview()
    drop('B')
    store.getState().reveal()
    await store.getState().answer(3)
    expect(store.getState().review?.current).toBeNull()
  })

  it('nothing due in the selection: a notice, no session', async () => {
    const { api } = selectionApi([])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await store.getState().startSelectionReview()
    expect(store.getState().review).toBeNull()
    expect(store.getState().toast?.message).toBe('Nada vencido na seleção')
  })

  it('ending the session refreshes the count of the selection', async () => {
    const { api } = selectionApi(['A', 'B'])
    const { store } = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(2))
    await store.getState().startSelectionReview()
    store.getState().reveal()
    await store.getState().answer(3)
    store.getState().endReview()
    await vi.waitFor(() => expect(store.getState().selectionDue).toBe(1))
  })

  it('the session of a block and the general one still use their own queues', async () => {
    const getStudyQueue = vi.fn(async (): Promise<QueueItem[]> => [])
    const { api } = selectionApi(['A'])
    const { store } = await openStore({ ...api, getStudyQueue })
    await store.getState().startReview('BLOCO')
    expect(getStudyQueue).toHaveBeenCalledWith(['BLOCO'])
    expect(api.getStudySelection).not.toHaveBeenCalled()
  })
})
