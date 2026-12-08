import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiStatus } from '../../../core/aiBridge'
import { AI_FOLLOW_PAUSE_MS, AI_TOUCH_MS } from './ai'
import { createBoardStore, type BoardStore } from './boardStore'
import { fakeApi, summary, type FakeApi } from './testing'

const active: AiStatus = {
  state: 'active',
  agent: 'Claude',
  task: 'Organizar',
  startedAt: '2026-11-06T12:00:00.000Z',
  actions: 0
}

const idle = (over: Partial<Extract<AiStatus, { state: 'idle' }>['last']> = {}): AiStatus => ({
  state: 'idle',
  last: { agent: 'Claude', summary: '', actions: 3, reason: 'finished', ...over }
})

async function openStore(fake: FakeApi): Promise<BoardStore> {
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return store
}

describe('AI mode in the window', () => {
  it('starts normal', async () => {
    const store = await openStore(fakeApi())
    expect(store.getState().ai).toEqual({ state: 'idle' })
  })

  it('shows a session that was already running when the window opened', async () => {
    const store = await openStore(fakeApi({ getAiStatus: async () => active }))
    await vi.waitFor(() => expect(store.getState().ai).toEqual(active))
  })

  it('follows the events from the main process right away', async () => {
    const fake = fakeApi()
    const store = await openStore(fake)

    fake.emitAi(active)
    expect(store.getState().ai.state).toBe('active')

    fake.emitAi(idle())
    expect(store.getState().ai.state).toBe('idle')
  })

  describe('when it ends', () => {
    async function ended(status: AiStatus) {
      const fake = fakeApi()
      const store = await openStore(fake)
      fake.emitAi(active)
      fake.emitAi(status)
      return store.getState().toast?.message
    }

    it('says who finished and how much was done', async () => {
      await expect(ended(idle())).resolves.toBe('Claude terminou · 3 ações')
    })

    it('uses the singular for one action', async () => {
      await expect(ended(idle({ actions: 1 }))).resolves.toBe('Claude terminou · 1 ação')
    })

    it('says nothing changed, when nothing did', async () => {
      await expect(ended(idle({ actions: 0 }))).resolves.toBe('Claude terminou · nada mudou')
    })

    it('shows the summary from the AI', async () => {
      await expect(ended(idle({ summary: 'Criei o bloco' }))).resolves.toBe(
        'Claude terminou · 3 ações · Criei o bloco'
      )
    })

    it('explains an AI that went silent', async () => {
      await expect(ended(idle({ reason: 'expired' }))).resolves.toBe(
        'Modo IA encerrado: Claude parou de responder'
      )
    })

    it('confirms when the user stopped it', async () => {
      await expect(ended(idle({ reason: 'stopped' }))).resolves.toBe('Modo IA encerrado')
    })

    it('stays quiet when the folder was simply closed', async () => {
      await expect(ended({ state: 'idle' })).resolves.toBeUndefined()
    })
  })

  describe('notes touched by the AI', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    const snapshot = (notes: ReturnType<typeof summary>[]) => ({
      notes,
      blocks: [],
      links: [],
      areas: []
    })

    it('marks new and changed notes, not the others', async () => {
      const a = summary({ id: 'A', hash: 'h1' })
      const b = summary({ id: 'B', hash: 'h2' })
      const fake = fakeApi({}, [a, b])
      const store = await openStore(fake)
      fake.emitAi(active)

      fake.emitBoardChanged(snapshot([{ ...a, hash: 'novo' }, b, summary({ id: 'C' })]))

      expect(store.getState().aiTouched).toEqual(['A', 'C'])
    })

    it('marks a note the AI only moved', async () => {
      const a = summary({ id: 'A' })
      const fake = fakeApi({}, [a])
      const store = await openStore(fake)
      fake.emitAi(active)

      fake.emitBoardChanged(snapshot([{ ...a, position: { x: 9, y: 9 } }]))

      expect(store.getState().aiTouched).toEqual(['A'])
    })

    it('marks nothing outside AI mode', async () => {
      const a = summary({ id: 'A' })
      const fake = fakeApi({}, [a])
      const store = await openStore(fake)

      fake.emitBoardChanged(snapshot([{ ...a, hash: 'novo' }]))

      expect(store.getState().aiTouched).toEqual([])
    })

    it('the mark fades on its own', async () => {
      const a = summary({ id: 'A' })
      const fake = fakeApi({}, [a])
      const store = await openStore(fake)
      fake.emitAi(active)
      fake.emitBoardChanged(snapshot([{ ...a, hash: 'novo' }]))

      vi.advanceTimersByTime(AI_TOUCH_MS + 1)

      expect(store.getState().aiTouched).toEqual([])
    })

    it('the last changes of a session still show after it ends', async () => {
      const a = summary({ id: 'A' })
      const fake = fakeApi({}, [a])
      const store = await openStore(fake)
      fake.emitAi(active)
      fake.emitBoardChanged(snapshot([{ ...a, hash: 'novo' }]))
      fake.emitAi(idle())

      expect(store.getState().aiTouched).toEqual(['A'])
    })
  })

  describe('following the AI', () => {
    const study = summary({ id: 'S', space: 'study' })
    const block = { id: 'B', name: 'Casa', position: { x: 0, y: 0 }, color: '#000' }
    const open = summary({ id: 'A' })

    async function following(over: Parameters<typeof fakeApi>[0] = {}) {
      const fake = fakeApi(over, [open, study])
      const store = await openStore(fake)
      fake.emitBoardChanged({ notes: [open, study], blocks: [block], links: [], areas: [] })
      fake.emitAi(active)
      return { fake, store }
    }

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('centers what the AI is working on', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      expect(store.getState().focus).toMatchObject({ nodeId: 'A', follow: true })
    })

    it('blocks count too', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'B' })
      expect(store.getState().focus).toMatchObject({ nodeId: 'B' })
    })

    it('goes to the other tab with the AI', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'S' })

      expect(store.getState().tab).toBe('study')
      expect(store.getState().focus).toMatchObject({ nodeId: 'S', follow: true })
    })

    it('and comes back', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'S' })
      vi.advanceTimersByTime(1000)
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      expect(store.getState().tab).toBe('notes')
    })

    it('a whole tab means showing the whole tab', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'space', space: 'study' })

      expect(store.getState().tab).toBe('study')
      expect(store.getState().focus).toMatchObject({ nodeId: null, follow: true })
    })

    it('ignores something the window does not have', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'SUMIU' })
      expect(store.getState().focus).toBeNull()
    })

    it('never moves the screen outside AI mode', async () => {
      const fake = fakeApi({}, [open])
      const store = await openStore(fake)
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      expect(store.getState().focus).toBeNull()
    })

    it('an edit made straight in the .txt is followed too', async () => {
      const { fake, store } = await following()
      fake.emitBoardChanged({
        notes: [open, { ...study, hash: 'novo' }],
        blocks: [block],
        links: [],
        areas: []
      })
      expect(store.getState().tab).toBe('study')
      expect(store.getState().focus).toMatchObject({ nodeId: 'S' })
    })

    it('does not aim twice at the same note for a single change', async () => {
      const { fake, store } = await following()
      fake.emitBoardChanged({
        notes: [{ ...open, hash: 'novo' }, study],
        blocks: [block],
        links: [],
        areas: []
      })
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      expect(store.getState().focus?.seq).toBe(1)
    })

    it('but goes back to a note the AI changes again later', async () => {
      const { fake, store } = await following()
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      vi.advanceTimersByTime(1000)
      fake.emitAiFocus({ kind: 'node', id: 'A' })
      expect(store.getState().focus?.seq).toBe(2)
    })

    describe('the user comes first', () => {
      it('the sign turns following off and on', async () => {
        const { fake, store } = await following()

        store.getState().toggleAiFollow()
        fake.emitAiFocus({ kind: 'node', id: 'S' })
        expect(store.getState().tab).toBe('notes')
        expect(store.getState().focus).toBeNull()

        store.getState().toggleAiFollow()
        fake.emitAiFocus({ kind: 'node', id: 'S' })
        expect(store.getState().tab).toBe('study')
      })

      it('moving the canvas by hand wins while the hand is on it', async () => {
        const { fake, store } = await following()
        store.getState().setUserNavigating(true)

        vi.advanceTimersByTime(AI_FOLLOW_PAUSE_MS * 3)
        fake.emitAiFocus({ kind: 'node', id: 'A' })

        expect(store.getState().focus).toBeNull()
      })

      it('after letting go, following waits a moment, then resumes', async () => {
        const { fake, store } = await following()
        store.getState().setUserNavigating(true)
        store.getState().setUserNavigating(false)

        vi.advanceTimersByTime(AI_FOLLOW_PAUSE_MS - 100)
        fake.emitAiFocus({ kind: 'node', id: 'A' })
        expect(store.getState().focus).toBeNull()

        vi.advanceTimersByTime(200)
        fake.emitAiFocus({ kind: 'node', id: 'A' })
        expect(store.getState().focus).toMatchObject({ nodeId: 'A' })
      })

      it('a review in progress is never interrupted', async () => {
        const { fake, store } = await following()
        store.setState({ review: {} as never })
        fake.emitAiFocus({ kind: 'node', id: 'S' })
        expect(store.getState().tab).toBe('notes')
      })

      it('an open dialog is never pulled away', async () => {
        const { fake, store } = await following()
        store.setState({ trash: [] })
        fake.emitAiFocus({ kind: 'node', id: 'S' })
        expect(store.getState().tab).toBe('notes')
      })

      it('the notes the AI changed still light up when not following', async () => {
        const { fake, store } = await following()
        store.getState().toggleAiFollow()
        fake.emitBoardChanged({
          notes: [{ ...open, hash: 'novo' }, study],
          blocks: [block],
          links: [],
          areas: []
        })
        expect(store.getState().aiTouched).toEqual(['A'])
      })
    })
  })

  it('copying the prompt tells the user what to do next', async () => {
    const copyAiPrompt = vi.fn(async () => ({ words: 1500 }))
    const store = await openStore(fakeApi({ copyAiPrompt }))

    await store.getState().copyAiPrompt()

    expect(copyAiPrompt).toHaveBeenCalledOnce()
    expect(store.getState().toast?.message).toMatch(/copiado.*cole/i)
  })

  it('copying asks for the prompt of the open tab', async () => {
    const copyAiPrompt = vi.fn(async () => ({ words: 4000 }))
    const store = await openStore(fakeApi({ copyAiPrompt }))

    await store.getState().copyAiPrompt()
    store.getState().setTab('study')
    await store.getState().copyAiPrompt()

    expect(copyAiPrompt.mock.calls).toEqual([['notes'], ['study']])
  })

  it('the study prompt tells the user to name the subject and the chapter', async () => {
    const store = await openStore(fakeApi({ copyAiPrompt: async () => ({ words: 4000 }) }))
    store.getState().setTab('study')

    await store.getState().copyAiPrompt()

    expect(store.getState().toast?.message).toMatch(/flashcards.*copiado.*disciplina.*capítulo/i)
  })

  it('a failed copy becomes an error message', async () => {
    const copyAiPrompt = async () => {
      throw new Error('sem acesso')
    }
    const store = await openStore(fakeApi({ copyAiPrompt }))

    await store.getState().copyAiPrompt()

    expect(store.getState().error).toContain('sem acesso')
  })

  it('stopping asks the main process', async () => {
    const stopAiMode = vi.fn(async () => {})
    const store = await openStore(fakeApi({ stopAiMode }))

    await store.getState().stopAiMode()

    expect(stopAiMode).toHaveBeenCalledOnce()
  })
})
