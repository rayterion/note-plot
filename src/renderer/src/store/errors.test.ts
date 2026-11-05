import { describe, expect, it, vi } from 'vitest'
import { createBoardStore } from './boardStore'
import { errorMessage } from './errors'
import { fakeApi, summary } from './testing'

const EROFS = new Error(
  "Error invoking remote method 'moveNote': Error: EROFS: read-only file system, open '/mnt/games/x/.a.json.tmp-1'"
)

describe('errorMessage', () => {
  it('explains a read-only folder instead of showing the system error', () => {
    const text = errorMessage(EROFS)

    expect(text).toMatch(/somente leitura/i)
    expect(text).toMatch(/Windows/)
    expect(text).not.toMatch(/EROFS|invoking remote/)
  })

  it('removes the Electron prefix from other errors', () => {
    expect(
      errorMessage(
        new Error("Error invoking remote method 'moveNote': Error: Nota não encontrada: N1")
      )
    ).toBe('Nota não encontrada: N1')
  })

  it('leaves ordinary errors and non-errors alone', () => {
    expect(errorMessage(new Error('disco cheio'))).toBe('disco cheio')
    expect(errorMessage('texto')).toBe('texto')
  })
})

describe('a read-only folder', () => {
  const readOnly = async () => {
    throw EROFS
  }

  async function openNote(saveNote: () => Promise<never>) {
    const fake = fakeApi({
      saveNote,
      moveNote: readOnly,
      readNote: async () => ({ text: 'Oi', hash: 'h1' })
    })
    const store = createBoardStore(fake.api)
    await store.getState().init()
    await store.getState().openNote('N1')
    return store
  }

  it('a move is undone on screen and explained', async () => {
    const store = await openNote(readOnly)
    const before = summary().position

    await store.getState().moveNote('N1', { x: 500, y: 500 })

    expect(store.getState().notes.N1!.position).toEqual(before)
    expect(store.getState().error).toMatch(/somente leitura/i)
  })

  it('closing a note that could not be saved keeps the panel and the typed text', async () => {
    const store = await openNote(readOnly)
    store.getState().editPanel('texto que não pode sumir')

    await store.getState().closePanel()

    expect(store.getState().panel?.text).toBe('texto que não pode sumir')
    expect(store.getState().panel?.status).toBe('error')
  })

  it('opening another note does not throw the unsaved text away either', async () => {
    const store = await openNote(readOnly)
    store.getState().editPanel('texto que não pode sumir')

    await store.getState().openNote('N2')

    expect(store.getState().panel).toMatchObject({
      noteId: 'N1',
      text: 'texto que não pode sumir'
    })
  })

  it('saves and closes normally once the folder is writable again', async () => {
    let writable = false
    const saveNote = vi.fn(async () => {
      if (!writable) throw EROFS
      return { ok: true as const, note: summary() }
    })
    const store = await openNote(saveNote as never)
    store.getState().editPanel('texto')
    await store.getState().closePanel()

    writable = true
    await store.getState().closePanel()

    expect(store.getState().panel).toBeNull()
    expect(saveNote).toHaveBeenCalledTimes(2)
  })
})
