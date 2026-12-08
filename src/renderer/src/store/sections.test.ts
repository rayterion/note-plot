// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '../../../core/model'
import { NO_BLOCK } from '../../../core/study'
import type { NotePlotApi } from '../../../shared/ipc'
import { loadSections, saveSections } from '../study/sectionPrefs'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const preview = [
  { rating: 1 as const, label: '1 d' },
  { rating: 2 as const, label: '2 d' },
  { rating: 3 as const, label: '3 d' },
  { rating: 4 as const, label: '8 d' }
]

const block = (id: string, name: string): Block => ({
  id,
  name,
  position: { x: 0, y: 0 },
  color: '#888',
  space: 'study'
})

/** Cards e as seções de cada um; a fila encolhe a cada resposta, como no processo principal. */
function sectionApi(cards: Record<string, string[]>) {
  const pending = new Set(Object.keys(cards))
  const inScope = (id: string, blockIds?: string[]) =>
    !blockIds ||
    (cards[id]!.length === 0
      ? blockIds.includes(NO_BLOCK)
      : cards[id]!.some((b) => blockIds.includes(b)))
  const api = {
    getStudyQueue: vi.fn(async (blockIds?: string[]) =>
      [...pending]
        .filter((id) => inScope(id, blockIds))
        .map((noteId) => ({
          noteId,
          status: 'new' as const
        }))
    ),
    getStudySections: vi.fn(async () => {
      const counts: Record<string, number> = {}
      for (const id of pending) {
        for (const b of cards[id]!.length ? cards[id]! : [NO_BLOCK])
          counts[b] = (counts[b] ?? 0) + 1
      }
      return counts
    }),
    getStudyCard: vi.fn(async () => ({ badge: null, preview })),
    readNote: vi.fn(async (id: string) => ({ text: `conteúdo de ${id}`, hash: 'h' })),
    reviewCard: vi.fn(async (noteId: string) => {
      pending.delete(noteId)
      return summary({ id: noteId, space: 'study' })
    })
  } satisfies Partial<NotePlotApi>
  return api
}

async function openStore(
  over: Partial<NotePlotApi>,
  blocks = [block('BIO', 'Bio'), block('HIS', 'História')]
) {
  const fake = fakeApi({
    ...over,
    openFolder: async (folder) => ({
      ok: true,
      folder,
      snapshot: { notes: [summary()], blocks, links: [], areas: [] }
    })
  })
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return store
}

beforeEach(() => localStorage.clear())

describe('choosing the sections to review', () => {
  it('starts with every section, and knows how much each one has', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'], C: [] })
    const store = await openStore(api)

    expect(store.getState().reviewSections).toBeNull()
    expect(store.getState().sectionCounts).toEqual({ BIO: 1, HIS: 1, [NO_BLOCK]: 1 })
  })

  it('the dashboard review uses the chosen sections, mixed', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'], C: [] })
    const store = await openStore(api)

    await store.getState().setReviewSections(['HIS', NO_BLOCK])
    await store.getState().startReview()

    expect(api.getStudyQueue).toHaveBeenLastCalledWith(['HIS', NO_BLOCK])
    expect(store.getState().review).toMatchObject({ blockIds: ['HIS', NO_BLOCK], remaining: 2 })
  })

  it('says how much the chosen sections have, for the button', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'], C: ['HIS'] })
    const store = await openStore(api)

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().sectionPending).toBe(2)
    await store.getState().setReviewSections(null)
    expect(store.getState().sectionPending).toBeNull()
  })

  it('an empty choice means every section again (never a dead end)', async () => {
    const store = await openStore(sectionApi({ A: ['BIO'] }))

    await store.getState().setReviewSections([])

    expect(store.getState().reviewSections).toBeNull()
  })

  it('the block button reviews only that block, and it shows as the choice', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'] })
    const store = await openStore(api)

    await store.getState().startReview('BIO')

    expect(api.getStudyQueue).toHaveBeenLastCalledWith(['BIO'])
    expect(store.getState().reviewSections).toEqual(['BIO'])
    expect(store.getState().review?.current?.noteId).toBe('A')
  })

  it('remembers the choice for the folder, on this machine', async () => {
    const store = await openStore(sectionApi({ A: ['BIO'] }))

    await store.getState().setReviewSections(['BIO'])

    expect(loadSections('/notas')).toEqual(['BIO'])
  })

  it('opening the folder again brings the choice back, without blocks that no longer exist', async () => {
    saveSections('/notas', ['BIO', 'APAGADO', NO_BLOCK])
    const store = await openStore(sectionApi({ A: ['BIO'] }))

    expect(store.getState().reviewSections).toEqual(['BIO', NO_BLOCK])
  })

  it('if every chosen block is gone, it goes back to every section', async () => {
    saveSections('/notas', ['APAGADO'])
    const store = await openStore(sectionApi({ A: ['BIO'] }))

    expect(store.getState().reviewSections).toBeNull()
  })
})

describe('changing the sections in the middle of the review', () => {
  it('switches the queue right away; the current card goes if it is not in the new choice', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'], C: ['HIS'] })
    const store = await openStore(api)
    await store.getState().startReview()
    expect(store.getState().review?.current?.noteId).toBe('A')

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().review).toMatchObject({
      blockIds: ['HIS'],
      current: { noteId: 'B' },
      revealed: false,
      remaining: 2
    })
  })

  it('keeps the current card, even revealed, if it is still in the choice', async () => {
    const api = sectionApi({ A: ['BIO', 'HIS'], B: ['BIO'], C: ['HIS'] })
    const store = await openStore(api)
    await store.getState().startReview()
    store.getState().reveal()

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().review).toMatchObject({
      current: { noteId: 'A' },
      revealed: true,
      remaining: 2
    })
  })

  it('keeps counting the answers already given in the session', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['BIO'], C: ['HIS'] })
    const store = await openStore(api)
    await store.getState().startReview()
    store.getState().reveal()
    await store.getState().answer(3)

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().review).toMatchObject({ done: 1, current: { noteId: 'C' } })
  })

  it('from the end screen, choosing another section goes on with its cards', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'] })
    const store = await openStore(api)
    await store.getState().startReview('BIO')
    store.getState().reveal()
    await store.getState().answer(3)
    expect(store.getState().review?.current).toBeNull()

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().review?.current?.noteId).toBe('B')
  })

  it('answering refreshes the count of each section', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['BIO'] })
    const store = await openStore(api)
    await store.getState().startReview()
    store.getState().reveal()

    await store.getState().answer(3)

    await vi.waitFor(() => expect(store.getState().sectionCounts).toEqual({ BIO: 1 }))
  })

  it('an older answer from the main process does not overwrite a newer choice', async () => {
    const api = sectionApi({ A: ['BIO'], B: ['HIS'], C: [] })
    const store = await openStore(api)
    await store.getState().startReview()
    let release!: () => void
    const slow = new Promise<void>((r) => (release = r))
    api.getStudyQueue.mockImplementationOnce(async () => {
      await slow
      return [{ noteId: 'B', status: 'new' as const }]
    })

    const first = store.getState().setReviewSections(['HIS'])
    await store.getState().setReviewSections([NO_BLOCK])
    release()
    await first

    expect(store.getState().review).toMatchObject({
      blockIds: [NO_BLOCK],
      current: { noteId: 'C' }
    })
  })

  it('a review of the canvas selection ignores the section choice', async () => {
    const api = {
      ...sectionApi({ A: ['BIO'], B: ['HIS'] }),
      getStudySelection: vi.fn(async () => [{ noteId: 'A', status: 'due' as const }])
    }
    const store = await openStore(api)
    store.getState().setSelection(['A', 'B'])
    await store.getState().startSelectionReview()

    await store.getState().setReviewSections(['HIS'])

    expect(store.getState().review).toMatchObject({ noteIds: ['A', 'B'], current: { noteId: 'A' } })
    expect(store.getState().review?.blockIds).toBeUndefined()
  })
})
