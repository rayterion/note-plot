import { describe, expect, it, vi } from 'vitest'
import type { StudyBadge } from '../../../core/studyService'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const badge = (over: Partial<StudyBadge> = {}): StudyBadge => ({
  status: 'scheduled',
  phase: 'review',
  due: '2026-11-07T12:00:00.000Z',
  overdueDays: 0,
  changed: false,
  nextIn: '3 d',
  ...over
})

const notes = [
  summary({ id: 'A', space: 'study', study: badge() }),
  summary({ id: 'B', space: 'study', study: badge({ nextIn: '9 d' }) }),
  summary({ id: 'P', space: 'notes' })
]

async function openStore(over: Partial<NotePlotApi> = {}) {
  const fake = fakeApi(over, notes)
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('study badges while the app stays open', () => {
  it('"Próxima" turns into "Atrasada" without any change in the folder', async () => {
    const overdue = badge({ status: 'overdue', overdueDays: 2, nextIn: null })
    const getStudyBadges = vi.fn(async () => ({ A: overdue, B: badge({ nextIn: '9 d' }) }))
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })

    await store.getState().refreshBadges()

    expect(store.getState().notes.A?.study).toEqual(overdue)
  })

  it('a badge that did not change keeps the same note object: the card does not re-render', async () => {
    const getStudyBadges = vi.fn(async () => ({
      A: badge({ nextIn: '2 d' }),
      B: badge({ nextIn: '9 d' })
    }))
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })
    const before = store.getState().notes

    await store.getState().refreshBadges()

    expect(store.getState().notes.B).toBe(before.B)
    expect(store.getState().notes.P).toBe(before.P)
    expect(store.getState().notes.A).not.toBe(before.A)
  })

  it('nothing changed, nothing is set', async () => {
    const getStudyBadges = vi.fn(async () => ({ A: badge(), B: badge({ nextIn: '9 d' }) }))
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })
    const before = store.getState().notes
    await store.getState().refreshBadges()
    expect(store.getState().notes).toBe(before)
  })

  it('on the Notas tab nothing is asked: the badges only show in Estudos', async () => {
    const getStudyBadges = vi.fn(async () => ({}))
    const { store } = await openStore({ getStudyBadges })
    await store.getState().refreshBadges()
    expect(getStudyBadges).not.toHaveBeenCalled()
  })

  it('entering the Estudos tab refreshes them', async () => {
    const getStudyBadges = vi.fn(async () => ({ A: badge({ nextIn: '1 d' }) }))
    const { store } = await openStore({ getStudyBadges })
    store.getState().setTab('study')
    await vi.waitFor(() => expect(store.getState().notes.A?.study?.nextIn).toBe('1 d'))
  })

  it('a late answer does not overwrite a newer one', async () => {
    const late = deferred<Record<string, StudyBadge>>()
    const getStudyBadges = vi
      .fn()
      .mockReturnValueOnce(late.promise)
      .mockResolvedValue({ A: badge({ nextIn: '1 d' }) })
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })
    const first = store.getState().refreshBadges()
    await store.getState().refreshBadges()
    late.resolve({ A: badge({ nextIn: '5 d' }) })
    await first
    expect(store.getState().notes.A?.study?.nextIn).toBe('1 d')
  })

  it('a note that left Estudos meanwhile does not get a badge back', async () => {
    const getStudyBadges = vi.fn(async () => ({ P: badge() }))
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })
    await store.getState().refreshBadges()
    expect(store.getState().notes.P?.study).toBeNull()
  })

  it('a failure keeps the badges and shows no error (the clock would repeat it)', async () => {
    const getStudyBadges = vi.fn().mockRejectedValue(new Error('sem pasta'))
    const { store } = await openStore({ getStudyBadges })
    store.setState({ tab: 'study' })
    await store.getState().refreshBadges()
    expect(store.getState().notes.A?.study).toEqual(badge())
    expect(store.getState().error).toBeNull()
  })
})
