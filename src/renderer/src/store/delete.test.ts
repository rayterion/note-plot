import { describe, expect, it, vi } from 'vitest'
import type { NotePlotApi, SaveNoteResult } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const block = {
  id: 'B1',
  name: 'Casa',
  position: { x: 0, y: 0 },
  color: '#000',
  space: 'notes' as const
}

async function openStore(over: Partial<NotePlotApi> = {}) {
  const notes = [summary({ id: 'N1', categoryIds: ['B1'] }), summary({ id: 'N2' })]
  const fake = fakeApi(
    {
      openFolder: async (folder) => ({
        ok: true,
        folder,
        snapshot: {
          notes,
          blocks: [block],
          links: [{ id: 'L1', fromNoteId: 'N1', toNoteId: 'N2' }],
          areas: []
        }
      }),
      ...over
    },
    notes
  )
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('deleting a note', () => {
  it('removes it (and its links) from the canvas and offers undo', async () => {
    const deleteNote = vi.fn(async () => ({ trashId: 'T1' }))
    const { store } = await openStore({ deleteNote })

    await store.getState().deleteNote('N1')

    expect(deleteNote).toHaveBeenCalledWith('N1')
    expect(store.getState().notes.N1).toBeUndefined()
    expect(store.getState().links).toEqual([])
    expect(store.getState().toast).toMatchObject({
      message: 'Nota excluída',
      undo: { kind: 'trash', trashId: 'T1' }
    })
  })

  it('an open note is saved and its panel closed before deleting', async () => {
    const calls: string[] = []
    const { store } = await openStore({
      readNote: async () => ({ text: 'antes', hash: 'h1' }),
      saveNote: vi.fn(async (): Promise<SaveNoteResult> => {
        calls.push('save')
        return { ok: true, note: summary({ id: 'N1', hash: 'h2' }) }
      }),
      deleteNote: vi.fn(async () => {
        calls.push('delete')
        return { trashId: 'T1' }
      })
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('editado')

    await store.getState().deleteNote('N1')

    expect(calls).toEqual(['save', 'delete'])
    expect(store.getState().panel).toBeNull()
  })

  it('does not delete while the open note has an unresolved conflict', async () => {
    const deleteNote = vi.fn()
    const { store } = await openStore({
      readNote: async () => ({ text: 'antes', hash: 'h1' }),
      saveNote: async () => ({
        ok: false,
        reason: 'conflict',
        disk: { text: 'outro', hash: 'h9' }
      }),
      deleteNote
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('meu')
    await store.getState().savePanel()

    await store.getState().deleteNote('N1')

    expect(deleteNote).not.toHaveBeenCalled()
    expect(store.getState().notes.N1).toBeDefined()
  })

  it('undo restores everything the main process brought back', async () => {
    const restored = {
      notes: [summary({ id: 'N1' }), summary({ id: 'N2' })],
      blocks: [block],
      links: [],
      areas: []
    }
    const restoreFromTrash = vi.fn(async () => restored)
    const { store } = await openStore({
      deleteNote: async () => ({ trashId: 'T1' }),
      restoreFromTrash
    })
    await store.getState().deleteNote('N1')

    await store.getState().undoDelete('T1')

    expect(restoreFromTrash).toHaveBeenCalledWith('T1')
    expect(store.getState().notes.N1).toBeDefined()
    expect(store.getState().toast?.message).toBe('Restaurado')
  })
})

describe('deleting a category', () => {
  it('removes the block, keeps its notes uncategorized and offers undo', async () => {
    const deleteBlock = vi.fn(async () => ({
      trashId: 'T2',
      notes: [summary({ id: 'N1', categoryIds: [] })]
    }))
    const { store } = await openStore({ deleteBlock })

    await store.getState().deleteBlock('B1')

    expect(store.getState().blocks.B1).toBeUndefined()
    expect(store.getState().notes.N1?.categoryIds).toEqual([])
    expect(store.getState().toast).toMatchObject({
      message: 'Categoria excluída (as notas ficaram, sem categoria)',
      undo: { kind: 'trash', trashId: 'T2' }
    })
  })
})
