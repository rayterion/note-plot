import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotePlotApi, SaveNoteResult } from '../../../shared/ipc'
import { AUTOSAVE_MS, createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function openStore(over: Partial<NotePlotApi> = {}, notes = [summary()]) {
  const fake = fakeApi(
    {
      readNote: vi.fn(async () => ({ text: 'Oi\ncorpo', hash: 'h1' })),
      saveNote: vi.fn(async (id: string, text: string): Promise<SaveNoteResult> => ({
        ok: true,
        note: summary({ id, title: text.split('\n')[0]!, hash: `h-${text}` })
      })),
      ...over
    },
    notes
  )
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('opening a note in the side panel', () => {
  it('starts closed', async () => {
    const { store } = await openStore()
    expect(store.getState().panel).toBeNull()
  })

  it('loads the full text from the main process', async () => {
    const { store, api } = await openStore()

    await store.getState().openNote('N1')

    expect(api.readNote).toHaveBeenCalledWith('N1')
    expect(store.getState().panel).toMatchObject({
      noteId: 'N1',
      text: 'Oi\ncorpo',
      baseHash: 'h1',
      status: 'saved'
    })
  })

  it('opening the same note again does not reload it', async () => {
    const { store, api } = await openStore()
    await store.getState().openNote('N1')

    await store.getState().openNote('N1')

    expect(api.readNote).toHaveBeenCalledTimes(1)
  })
})

describe('editing and autosave', () => {
  it('marks the panel dirty while typing', async () => {
    const { store } = await openStore()
    await store.getState().openNote('N1')

    store.getState().editPanel('Oi\ncorpo novo')

    expect(store.getState().panel).toMatchObject({ text: 'Oi\ncorpo novo', status: 'dirty' })
  })

  it(`saves ${AUTOSAVE_MS} ms after the last keystroke, with the base hash`, async () => {
    const { store, api } = await openStore()
    await store.getState().openNote('N1')

    store.getState().editPanel('Oi\na')
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100)
    store.getState().editPanel('Oi\nab')
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS - 100)
    expect(api.saveNote).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(200)

    expect(api.saveNote).toHaveBeenCalledOnce()
    expect(api.saveNote).toHaveBeenCalledWith('N1', 'Oi\nab', 'h1')
    expect(store.getState().panel).toMatchObject({ status: 'saved', baseHash: 'h-Oi\nab' })
  })

  it('Ctrl+S (savePanel) saves right away', async () => {
    const { store, api } = await openStore()
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nagora')

    await store.getState().savePanel()

    expect(api.saveNote).toHaveBeenCalledWith('N1', 'Oi\nagora', 'h1')
  })

  it('updates the card (summary) after saving', async () => {
    const { store } = await openStore()
    await store.getState().openNote('N1')
    store.getState().editPanel('Título novo\ncorpo')

    await store.getState().savePanel()

    expect(store.getState().notes.N1?.title).toBe('Título novo')
  })

  it('typing during a save keeps the panel dirty and saves again later', async () => {
    let finish: (r: SaveNoteResult) => void = () => {}
    const saveNote = vi.fn(() => new Promise<SaveNoteResult>((r) => (finish = r)))
    const { store } = await openStore({ saveNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nv1')

    const saving = store.getState().savePanel()
    store.getState().editPanel('Oi\nv2')
    finish({ ok: true, note: summary({ hash: 'h-v1' }) })
    await saving

    expect(store.getState().panel).toMatchObject({ status: 'dirty', baseHash: 'h-v1' })
  })

  it('a failed save keeps the text and shows the error', async () => {
    const { store } = await openStore({
      saveNote: vi.fn().mockRejectedValue(new Error('disco cheio'))
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nimportante')

    await store.getState().savePanel()

    expect(store.getState().panel).toMatchObject({ text: 'Oi\nimportante', status: 'error' })
    expect(store.getState().error).toMatch(/disco cheio/)
  })

  it('switching to another note saves the current one first', async () => {
    const { store, api } = await openStore({}, [summary(), summary({ id: 'N2', hash: 'h2' })])
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nantes de trocar')

    await store.getState().openNote('N2')

    expect(api.saveNote).toHaveBeenCalledWith('N1', 'Oi\nantes de trocar', 'h1')
    expect(store.getState().panel?.noteId).toBe('N2')
  })

  it('closing saves pending edits and closes the panel', async () => {
    const { store, api } = await openStore()
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nfechando')

    await store.getState().closePanel()

    expect(api.saveNote).toHaveBeenCalledOnce()
    expect(store.getState().panel).toBeNull()
  })
})

describe('conflicts', () => {
  const conflict: SaveNoteResult = {
    ok: false,
    reason: 'conflict',
    disk: { text: 'Do outro PC', hash: 'h-disk' }
  }

  it('a save that hits a changed file enters the conflict state, keeping my text', async () => {
    const { store } = await openStore({ saveNote: vi.fn().mockResolvedValue(conflict) })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')

    await store.getState().savePanel()

    expect(store.getState().panel).toMatchObject({
      status: 'conflict',
      text: 'Oi\nmeu',
      conflict: { text: 'Do outro PC', hash: 'h-disk' }
    })
  })

  it('does not autosave while in conflict', async () => {
    const saveNote = vi.fn().mockResolvedValue(conflict)
    const { store } = await openStore({ saveNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')
    await store.getState().savePanel()

    store.getState().editPanel('Oi\nmeu de novo')
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS * 3)

    expect(saveNote).toHaveBeenCalledOnce()
  })

  it('"use the disk version" replaces my text', async () => {
    const { store } = await openStore({ saveNote: vi.fn().mockResolvedValue(conflict) })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')
    await store.getState().savePanel()
    const revision = store.getState().panel!.revision

    await store.getState().resolveConflict('disk')

    expect(store.getState().panel).toMatchObject({
      text: 'Do outro PC',
      baseHash: 'h-disk',
      status: 'saved'
    })
    expect(store.getState().panel!.revision).toBeGreaterThan(revision)
  })

  it('"keep mine" force-saves without base hash', async () => {
    const saveNote = vi
      .fn()
      .mockResolvedValueOnce(conflict)
      .mockResolvedValueOnce({ ok: true, note: summary({ hash: 'h-mine' }) })
    const { store } = await openStore({ saveNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')
    await store.getState().savePanel()

    await store.getState().resolveConflict('mine')

    expect(saveNote).toHaveBeenLastCalledWith('N1', 'Oi\nmeu', null)
    expect(store.getState().panel).toMatchObject({ status: 'saved', baseHash: 'h-mine' })
  })

  it('"save mine as a copy" creates a new note with my text and shows the disk version', async () => {
    const createNote = vi.fn().mockResolvedValue(summary({ id: 'COPY', title: 'Oi' }))
    const { store } = await openStore({ saveNote: vi.fn().mockResolvedValue(conflict), createNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')
    await store.getState().savePanel()

    await store.getState().resolveConflict('copy')

    expect(createNote).toHaveBeenCalledWith(expect.objectContaining({ text: 'Oi\nmeu' }))
    expect(store.getState().notes.COPY).toBeDefined()
    expect(store.getState().panel).toMatchObject({ noteId: 'N1', text: 'Do outro PC' })
  })

  it('cannot close the panel with an unresolved conflict (my text would be lost)', async () => {
    const { store } = await openStore({ saveNote: vi.fn().mockResolvedValue(conflict) })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')
    await store.getState().savePanel()

    await store.getState().closePanel()

    expect(store.getState().panel).not.toBeNull()
    expect(store.getState().error).toMatch(/conflito/i)
  })
})

describe('changes from outside while the note is open', () => {
  it('without pending edits: reloads the new text silently', async () => {
    const readNote = vi
      .fn()
      .mockResolvedValueOnce({ text: 'Oi\nv1', hash: 'h1' })
      .mockResolvedValueOnce({ text: 'Oi\nv2 do Windows', hash: 'h2' })
    const { store, emitBoardChanged } = await openStore({ readNote })
    await store.getState().openNote('N1')

    emitBoardChanged({ notes: [summary({ hash: 'h2' })], blocks: [], links: [], areas: [] })

    await vi.waitFor(() =>
      expect(store.getState().panel).toMatchObject({
        text: 'Oi\nv2 do Windows',
        baseHash: 'h2',
        status: 'saved'
      })
    )
  })

  it('with pending edits: shows the conflict right away, keeping my text', async () => {
    const readNote = vi
      .fn()
      .mockResolvedValueOnce({ text: 'Oi\nv1', hash: 'h1' })
      .mockResolvedValueOnce({ text: 'Oi\nv2 do Windows', hash: 'h2' })
    const { store, emitBoardChanged } = await openStore({ readNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')

    emitBoardChanged({ notes: [summary({ hash: 'h2' })], blocks: [], links: [], areas: [] })

    await vi.waitFor(() =>
      expect(store.getState().panel).toMatchObject({
        status: 'conflict',
        text: 'Oi\nmeu',
        conflict: { text: 'Oi\nv2 do Windows' }
      })
    )
  })

  it('note deleted outside: clean panel closes; dirty panel keeps my text as a conflict', async () => {
    const { store, emitBoardChanged } = await openStore()
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nmeu')

    emitBoardChanged({ notes: [], blocks: [], links: [], areas: [] })

    expect(store.getState().panel).toMatchObject({
      status: 'conflict',
      conflict: null,
      text: 'Oi\nmeu'
    })
  })
})

describe('copy', () => {
  it('copies through the main process and shows a toast with the word count', async () => {
    const copyNote = vi.fn().mockResolvedValue({ words: 5231 })
    const { store } = await openStore({ copyNote })

    await store.getState().copyNote('N1')

    expect(copyNote).toHaveBeenCalledWith('N1', { withTitle: false, text: undefined })
    expect(store.getState().toast?.message).toBe('Copiado · 5.231 palavras')
  })

  it('copies the editor text when the open note has unsaved edits', async () => {
    const copyNote = vi.fn().mockResolvedValue({ words: 2 })
    const { store } = await openStore({ copyNote })
    await store.getState().openNote('N1')
    store.getState().editPanel('Oi\nnão salvo')

    await store.getState().copyNote('N1')

    expect(copyNote).toHaveBeenCalledWith('N1', { withTitle: false, text: 'Oi\nnão salvo' })
  })

  it('can copy with the title (it is not part of the content)', async () => {
    const copyNote = vi.fn().mockResolvedValue({ words: 1 })
    const { store } = await openStore({ copyNote })

    await store.getState().copyNote('N1', { withTitle: true })

    expect(copyNote).toHaveBeenCalledWith('N1', { withTitle: true, text: undefined })
  })
})

describe('creating notes opens them in the panel', () => {
  it('a new note opens in the panel', async () => {
    const createNote = vi.fn().mockResolvedValue(summary({ id: 'N2', title: '' }))
    const readNote = vi.fn().mockResolvedValue({ text: '', hash: 'h-empty' })
    const { store } = await openStore({ createNote, readNote })

    await store.getState().createNote({ x: 0, y: 0 })

    expect(store.getState().panel).toMatchObject({
      noteId: 'N2',
      text: '',
      status: 'saved',
      focusTitle: true
    })
  })

  it('opening an existing note puts the cursor in the text, not the title', async () => {
    const { store } = await openStore()
    await store.getState().openNote('N1')
    expect(store.getState().panel?.focusTitle).toBe(false)
  })

  it('requestEdit (double click on a far-away card) zooms to the note and opens it', async () => {
    const { store } = await openStore()

    await store.getState().requestEdit('N1')

    expect(store.getState().focus?.nodeId).toBe('N1')
    expect(store.getState().panel?.noteId).toBe('N1')
  })
})

describe('style', () => {
  it('sets color and icon and updates the card', async () => {
    const setNoteStyle = vi.fn().mockResolvedValue(summary({ color: 'azul', icon: 'prompt' }))
    const { store } = await openStore({ setNoteStyle })

    await store.getState().setNoteStyle('N1', { color: 'azul', icon: 'prompt' })

    expect(setNoteStyle).toHaveBeenCalledWith('N1', { color: 'azul', icon: 'prompt' })
    expect(store.getState().notes.N1).toMatchObject({ color: 'azul', icon: 'prompt' })
  })
})

describe('title (metadata, not in the text)', () => {
  it('renames through the main process and updates the card', async () => {
    const setNoteTitle = vi.fn().mockResolvedValue(summary({ title: 'Novo título' }))
    const { store } = await openStore({ setNoteTitle })

    await store.getState().renameNote('N1', 'Novo título')

    expect(setNoteTitle).toHaveBeenCalledWith('N1', 'Novo título')
    expect(store.getState().notes.N1?.title).toBe('Novo título')
  })

  it('does nothing when the title did not change', async () => {
    const setNoteTitle = vi.fn()
    const { store } = await openStore({ setNoteTitle })

    await store.getState().renameNote('N1', 'Oi')

    expect(setNoteTitle).not.toHaveBeenCalled()
  })

  it('renaming does not touch the text being edited', async () => {
    const setNoteTitle = vi.fn().mockResolvedValue(summary({ title: 'Outro' }))
    const { store } = await openStore({ setNoteTitle })
    await store.getState().openNote('N1')
    store.getState().editPanel('conteúdo em edição')

    await store.getState().renameNote('N1', 'Outro')

    expect(store.getState().panel).toMatchObject({ text: 'conteúdo em edição', status: 'dirty' })
  })
})
