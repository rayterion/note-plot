import { describe, expect, it, vi } from 'vitest'
import type { NoteHighlight, NoteSummary } from '../../../core/board'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const TODAY = '2026-11-04'

const notes = (): NoteSummary[] => [
  summary({ id: 'N1', highlightDate: '2026-11-01' }),
  summary({ id: 'N2', highlightDate: TODAY }),
  summary({ id: 'N3', highlightDate: '2026-12-25' }),
  summary({ id: 'N4' }),
  summary({ id: 'S1', space: 'study', highlightDate: '2026-11-02' })
]

/** Aplica as mudanças como o processo principal: devolve só as notas que mudaram. */
function fakeHighlights(current: NoteSummary[]) {
  return vi.fn(async (changes: NoteHighlight[]) =>
    changes.flatMap(({ id, date }) => {
      const note = current.find((n) => n.id === id)
      if (!note) return []
      note.highlightDate = date
      return [{ ...note }]
    })
  )
}

async function openStore(over: Partial<NotePlotApi> = {}) {
  const current = notes()
  const setNoteHighlights = fakeHighlights(current)
  const fake = fakeApi({ setNoteHighlights, ...over }, current)
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, setNoteHighlights, ...fake }
}

const dateOf = (store: Awaited<ReturnType<typeof openStore>>['store'], id: string) =>
  store.getState().notes[id]?.highlightDate

describe('today', () => {
  it('asks the main process when the folder opens', async () => {
    const { store } = await openStore({ getToday: async () => '2026-12-31' })

    expect(store.getState().today).toBe('2026-12-31')
  })

  it('moves on when the day turns, with the app open', async () => {
    const getToday = vi.fn(async () => TODAY)
    const { store } = await openStore({ getToday })

    getToday.mockResolvedValue('2026-11-05')
    await store.getState().refreshToday()

    expect(store.getState().today).toBe('2026-11-05')
  })

  it('does not touch the state while it is still the same day', async () => {
    const { store } = await openStore()
    const listener = vi.fn()
    store.subscribe(listener)

    await store.getState().refreshToday()

    expect(listener).not.toHaveBeenCalled()
  })

  it('keeps the last known day if the main process does not answer', async () => {
    const getToday = vi.fn(async () => TODAY)
    const { store } = await openStore({ getToday })

    getToday.mockRejectedValue(new Error('sem resposta'))
    await store.getState().refreshToday()

    expect(store.getState().today).toBe(TODAY)
    expect(store.getState().error).toBeNull()
  })
})

describe('setting the date', () => {
  it('sends it and shows the answer', async () => {
    const { store, setNoteHighlights } = await openStore()

    await store.getState().setNoteHighlight('N4', '2026-11-10')

    expect(setNoteHighlights).toHaveBeenCalledWith([{ id: 'N4', date: '2026-11-10' }])
    expect(dateOf(store, 'N4')).toBe('2026-11-10')
  })

  it('removes it with null, with no toast (nothing was dismissed)', async () => {
    const { store } = await openStore()

    await store.getState().setNoteHighlight('N3', null)

    expect(dateOf(store, 'N3')).toBeNull()
    expect(store.getState().toast).toBeNull()
  })

  it('shows the error if saving fails', async () => {
    const { store } = await openStore({
      setNoteHighlights: async () => {
        throw new Error('Data inválida: x')
      }
    })

    await store.getState().setNoteHighlight('N4', 'x')

    expect(store.getState().error).toBe('Data inválida: x')
    expect(dateOf(store, 'N4')).toBeNull()
  })
})

describe('dismissing one note', () => {
  it('removes the date of that note only and offers undo', async () => {
    const { store, setNoteHighlights } = await openStore()

    await store.getState().dismissHighlight('N1')

    expect(setNoteHighlights).toHaveBeenCalledWith([{ id: 'N1', date: null }])
    expect(dateOf(store, 'N1')).toBeNull()
    expect(dateOf(store, 'N2')).toBe(TODAY)
    expect(store.getState().toast).toMatchObject({
      message: 'Destaque dispensado',
      undo: { kind: 'highlight', changes: [{ id: 'N1', date: '2026-11-01' }] }
    })
  })

  it('undo brings the same date back', async () => {
    const { store } = await openStore()
    await store.getState().dismissHighlight('N1')

    await store.getState().undo(store.getState().toast!.undo!)

    expect(dateOf(store, 'N1')).toBe('2026-11-01')
  })

  it('does nothing for a note that is not highlighted', async () => {
    const { store, setNoteHighlights } = await openStore()

    await store.getState().dismissHighlight('N4')

    expect(setNoteHighlights).not.toHaveBeenCalled()
    expect(store.getState().toast).toBeNull()
  })
})

describe('dismissing all', () => {
  it('dismisses what is highlighted in the open tab, and nothing else', async () => {
    const { store, setNoteHighlights } = await openStore()

    await store.getState().dismissAllHighlights()

    expect(setNoteHighlights).toHaveBeenCalledWith([
      { id: 'N1', date: null },
      { id: 'N2', date: null }
    ])
    expect(dateOf(store, 'N3')).toBe('2026-12-25') // ainda não chegou
    expect(dateOf(store, 'S1')).toBe('2026-11-02') // outra aba: pode nem ter sido vista
    expect(store.getState().toast).toMatchObject({ message: '2 destaques dispensados' })
  })

  it('works on the Estudos tab too', async () => {
    const { store } = await openStore()
    store.setState({ tab: 'study' })

    await store.getState().dismissAllHighlights()

    expect(dateOf(store, 'S1')).toBeNull()
    expect(dateOf(store, 'N1')).toBe('2026-11-01')
  })

  it('undo brings all the dates back', async () => {
    const { store } = await openStore()
    await store.getState().dismissAllHighlights()

    await store.getState().undo(store.getState().toast!.undo!)

    expect(dateOf(store, 'N1')).toBe('2026-11-01')
    expect(dateOf(store, 'N2')).toBe(TODAY)
  })

  it('uses the singular for one note', async () => {
    const { store } = await openStore()
    await store.getState().dismissHighlight('N1')

    await store.getState().dismissAllHighlights()

    expect(store.getState().toast).toMatchObject({ message: '1 destaque dispensado' })
  })

  it('does nothing when no note is highlighted', async () => {
    const { store, setNoteHighlights } = await openStore()
    store.setState({ today: '2026-10-01' })

    await store.getState().dismissAllHighlights()

    expect(setNoteHighlights).not.toHaveBeenCalled()
  })

  it('keeps the notes highlighted if saving fails', async () => {
    const { store } = await openStore({
      setNoteHighlights: async () => {
        throw new Error('disco cheio')
      }
    })

    await store.getState().dismissAllHighlights()

    expect(dateOf(store, 'N1')).toBe('2026-11-01')
    expect(store.getState().error).toBe('disco cheio')
    expect(store.getState().toast).toBeNull()
  })
})
