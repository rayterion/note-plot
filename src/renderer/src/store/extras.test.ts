import { describe, expect, it, vi } from 'vitest'
import { versionId } from '../../../core/history'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const A = summary({ id: 'A', title: 'A', hash: 'hA' })
const B = summary({ id: 'B', title: 'B', hash: 'hB' })
const C = summary({ id: 'C', title: 'C', hash: 'hC', space: 'study' })

async function openStore(over: Partial<NotePlotApi> = {}, notes = [A, B, C]) {
  const fake = fakeApi(over, notes)
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

/** Abre a nota no painel e digita, deixando uma edição pendente. */
async function openAndType(store: Awaited<ReturnType<typeof openStore>>['store'], id: string) {
  await store.getState().openNote(id)
  store.getState().editPanel('digitado e ainda não salvo')
}

const readNote = async () => ({ text: 'no disco', hash: 'hA' })

describe('tags', () => {
  it('sends the tags and shows what the main process kept', async () => {
    const setNoteTags = vi.fn(async (id: string) => summary({ ...A, id, tags: ['casa'] }))
    const { store } = await openStore({ setNoteTags })

    await store.getState().setNoteTags('A', ['casa', 'Casa'])

    expect(setNoteTags).toHaveBeenCalledWith('A', ['casa', 'Casa'])
    expect(store.getState().notes['A']?.tags).toEqual(['casa'])
  })

  it('a failure becomes the error banner and the note stays as it was', async () => {
    const { store } = await openStore({
      setNoteTags: async () => {
        throw new Error('EROFS: read-only file system')
      }
    })

    await store.getState().setNoteTags('A', ['x'])

    expect(store.getState().error).toBeTruthy()
    expect(store.getState().notes['A']?.tags).toEqual([])
  })
})

describe('duplicate', () => {
  const copy = summary({ id: 'A2', title: 'A (cópia)', position: { x: 240, y: 0 } })

  it('adds the copy, goes to it and opens it with the cursor in the title', async () => {
    const duplicateNote = vi.fn(async () => copy)
    const { store } = await openStore({ duplicateNote, readNote })

    await store.getState().duplicateNote('A')

    expect(duplicateNote).toHaveBeenCalledWith('A')
    expect(store.getState().notes['A2']?.title).toBe('A (cópia)')
    expect(store.getState().focus?.nodeId).toBe('A2')
    expect(store.getState().panel).toMatchObject({ noteId: 'A2', focusTitle: true })
    expect(store.getState().toast?.message).toBe('Nota duplicada')
  })

  it('saves what is being typed first, so the copy has the latest text', async () => {
    const order: string[] = []
    const { store } = await openStore({
      readNote,
      saveNote: async (_id, text) => {
        order.push(`save:${text}`)
        return { ok: true, note: summary({ ...A, hash: 'hA2' }) }
      },
      duplicateNote: async () => {
        order.push('duplicate')
        return copy
      }
    })
    await openAndType(store, 'A')

    await store.getState().duplicateNote('A')

    expect(order).toEqual(['save:digitado e ainda não salvo', 'duplicate'])
  })

  it('does not duplicate while the open note has an unresolved conflict', async () => {
    const duplicateNote = vi.fn(async () => copy)
    const { store } = await openStore({
      readNote,
      duplicateNote,
      saveNote: async () => ({ ok: false, reason: 'conflict', disk: { text: 'outro', hash: 'x' } })
    })
    await openAndType(store, 'A')

    await store.getState().duplicateNote('A')

    expect(duplicateNote).not.toHaveBeenCalled()
    expect(store.getState().panel).toMatchObject({ noteId: 'A', status: 'conflict' })
    expect(store.getState().error).toMatch(/conflito/i)
  })

  it('a copied study card refreshes the study counters', async () => {
    const getStudyStats = vi.fn(async () => (await import('./testing')).emptyStats())
    const { store } = await openStore({
      readNote,
      getStudyStats,
      duplicateNote: async () => summary({ id: 'C2', space: 'study' })
    })
    getStudyStats.mockClear()

    await store.getState().duplicateNote('C')

    expect(getStudyStats).toHaveBeenCalled()
  })
})

describe('checklist on the card', () => {
  const ticked = summary({ ...A, hash: 'hA2', preview: '[x] a', checks: { done: 1, total: 1 } })

  it('toggles against the version the card shows and updates the card', async () => {
    const toggleNoteCheck = vi.fn(async () => ({ ok: true as const, note: ticked }))
    const { store } = await openStore({ toggleNoteCheck })

    await store.getState().toggleCheck('A', 0)

    expect(toggleNoteCheck).toHaveBeenCalledWith('A', 0, 'hA')
    expect(store.getState().notes['A']).toMatchObject({ preview: '[x] a', hash: 'hA2' })
  })

  it('a conflict warns and changes nothing', async () => {
    const { store } = await openStore({
      toggleNoteCheck: async () => ({ ok: false, reason: 'conflict', disk: null })
    })

    await store.getState().toggleCheck('A', 0)

    expect(store.getState().error).toMatch(/mudou/)
    expect(store.getState().notes['A']?.hash).toBe('hA')
  })

  it('with the note open and saved, the panel reloads the ticked text', async () => {
    let disk = { text: '[ ] a', hash: 'hA' }
    const { store } = await openStore({
      readNote: async () => disk,
      toggleNoteCheck: async () => {
        disk = { text: '[x] a', hash: 'hA2' }
        return { ok: true, note: ticked }
      }
    })
    await store.getState().openNote('A')

    await store.getState().toggleCheck('A', 0)

    await vi.waitFor(() =>
      expect(store.getState().panel).toMatchObject({
        text: '[x] a',
        baseHash: 'hA2',
        status: 'saved'
      })
    )
  })

  it('with unsaved typing in the open note, saves first and toggles on top of that', async () => {
    const calls: string[] = []
    const { store } = await openStore({
      readNote,
      saveNote: async () => {
        calls.push('save')
        return { ok: true, note: summary({ ...A, hash: 'hSaved' }) }
      },
      toggleNoteCheck: async (_id, _index, baseHash) => {
        calls.push(`toggle:${baseHash}`)
        return { ok: true, note: ticked }
      }
    })
    await openAndType(store, 'A')

    await store.getState().toggleCheck('A', 0)

    expect(calls).toEqual(['save', 'toggle:hSaved'])
  })

  it('does nothing for a note that is gone', async () => {
    const toggleNoteCheck = vi.fn()
    const { store } = await openStore({ toggleNoteCheck })

    await store.getState().toggleCheck('SUMIU', 0)

    expect(toggleNoteCheck).not.toHaveBeenCalled()
  })
})

describe('version history', () => {
  const v = (minute: number, text: string) => {
    const savedAt = new Date(Date.UTC(2026, 10, 3, 10, minute))
    return { id: versionId(savedAt, text), savedAt: savedAt.toISOString() }
  }
  const old = v(0, 'antigo')
  const older = v(-60, 'mais antigo')

  function historyApi() {
    return {
      listNoteVersions: vi.fn(async () => [old, older]),
      readNoteVersion: vi.fn(async (_id: string, id: string): Promise<string> =>
        id === old.id ? 'antigo' : 'mais antigo'
      )
    }
  }

  it('opens with the newest version already shown', async () => {
    const { store } = await openStore(historyApi())

    await store.getState().openHistory('A')

    expect(store.getState().history).toEqual({
      noteId: 'A',
      versions: [old, older],
      selected: old.id,
      text: 'antigo'
    })
  })

  it('a note without versions opens an empty history', async () => {
    const { store } = await openStore({ listNoteVersions: async () => [] })

    await store.getState().openHistory('A')

    expect(store.getState().history).toEqual({
      noteId: 'A',
      versions: [],
      selected: null,
      text: null
    })
  })

  it('picking another version shows its text; a slow older answer does not overwrite it', async () => {
    let release!: (text: string) => void
    const api = historyApi()
    const { store } = await openStore(api)
    await store.getState().openHistory('A')
    api.readNoteVersion.mockImplementationOnce(
      () => new Promise<string>((resolve) => (release = resolve))
    )

    const slow = store.getState().pickVersion(older.id)
    await store.getState().pickVersion(old.id)
    release('mais antigo')
    await slow

    expect(store.getState().history).toMatchObject({ selected: old.id, text: 'antigo' })
  })

  it('restoring updates the note, closes the screen and offers to undo', async () => {
    const api = historyApi()
    const before = v(5, 'texto de agora')
    const restoreNoteVersion = vi.fn(async () => summary({ ...A, hash: 'hOld' }))
    const { store } = await openStore({ ...api, restoreNoteVersion }, [
      summary({ ...A, hash: before.id.split('_')[1]! })
    ])
    await store.getState().openHistory('A')
    api.listNoteVersions.mockResolvedValueOnce([before, old, older])

    await store.getState().restoreVersion()

    expect(restoreNoteVersion).toHaveBeenCalledWith('A', old.id)
    expect(store.getState().notes['A']?.hash).toBe('hOld')
    expect(store.getState().history).toBeNull()
    expect(store.getState().toast).toMatchObject({
      message: 'Versão restaurada',
      undo: { kind: 'version', noteId: 'A', versionId: before.id }
    })

    await store.getState().undo(store.getState().toast!.undo!)
    expect(restoreNoteVersion).toHaveBeenLastCalledWith('A', before.id)
  })

  it('offers no undo when the text of before was not kept (an empty note)', async () => {
    const api = historyApi()
    const { store } = await openStore({
      ...api,
      restoreNoteVersion: async () => summary({ ...A, hash: 'hOld' })
    })
    await store.getState().openHistory('A')

    await store.getState().restoreVersion()

    expect(store.getState().toast?.message).toBe('Versão restaurada')
    expect(store.getState().toast?.undo).toBeUndefined()
  })

  it('with the note open, the panel shows the restored text', async () => {
    let disk = { text: 'texto de agora', hash: 'hA' }
    const { store } = await openStore({
      ...historyApi(),
      readNote: async () => disk,
      restoreNoteVersion: async () => {
        disk = { text: 'antigo', hash: 'hOld' }
        return summary({ ...A, hash: 'hOld' })
      }
    })
    await store.getState().openNote('A')
    await store.getState().openHistory('A')

    await store.getState().restoreVersion()

    await vi.waitFor(() =>
      expect(store.getState().panel).toMatchObject({ text: 'antigo', status: 'saved' })
    )
  })

  it('unsaved typing is saved before the history opens, so it becomes a version too', async () => {
    const order: string[] = []
    const { store } = await openStore({
      readNote,
      saveNote: async () => {
        order.push('save')
        return { ok: true, note: summary({ ...A, hash: 'hA2' }) }
      },
      listNoteVersions: async () => {
        order.push('list')
        return []
      }
    })
    await openAndType(store, 'A')

    await store.getState().openHistory('A')

    expect(order).toEqual(['save', 'list'])
  })

  it('closing discards a version that was still loading', async () => {
    let release!: (text: string) => void
    const { store } = await openStore({
      listNoteVersions: async () => [old],
      readNoteVersion: () => new Promise<string>((resolve) => (release = resolve))
    })
    const opening = store.getState().openHistory('A')
    await vi.waitFor(() => expect(store.getState().history?.selected).toBe(old.id))

    store.getState().closeHistory()
    release('antigo')
    await opening

    expect(store.getState().history).toBeNull()
  })

  it('nothing selected, nothing restored', async () => {
    const restoreNoteVersion = vi.fn()
    const { store } = await openStore({ listNoteVersions: async () => [], restoreNoteVersion })
    await store.getState().openHistory('A')

    await store.getState().restoreVersion()

    expect(restoreNoteVersion).not.toHaveBeenCalled()
  })
})

describe('actions on the selection', () => {
  it('counts only selected notes that still exist in the open tab', async () => {
    const { store } = await openStore()

    store.getState().setSelection(['A', 'B', 'C', 'SUMIU'])

    expect(
      store
        .getState()
        .selectedNotes()
        .map((n) => n.id)
    ).toEqual(['A', 'B'])
  })

  it('paints every selected note, skipping the ones already in that color', async () => {
    const setNoteStyle = vi.fn(async (id: string) => summary({ id, color: 'azul' }))
    const { store } = await openStore({ setNoteStyle }, [A, summary({ ...B, color: 'azul' })])
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkSetColor('azul')

    expect(setNoteStyle.mock.calls).toEqual([['A', { color: 'azul' }]])
    expect(store.getState().notes['A']?.color).toBe('azul')
    expect(store.getState().toast?.message).toBe('Cor mudada em 1 nota')
  })

  it('puts the selection in a block, once each', async () => {
    const addNoteCategory = vi.fn(async (id: string, blockId: string) =>
      summary({ id, categoryIds: [blockId] })
    )
    const { store } = await openStore({ addNoteCategory }, [
      A,
      summary({ ...B, categoryIds: ['B1'] })
    ])
    store.setState({
      blocks: { B1: { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#000' } }
    })
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkAddCategory('B1')

    expect(addNoteCategory.mock.calls).toEqual([['A', 'B1']])
    expect(store.getState().toast?.message).toBe('1 nota em Casa')
  })

  it('adds a tag to the selection without dropping the tags each note had', async () => {
    const setNoteTags = vi.fn(async (id: string, tags: string[]) => summary({ id, tags }))
    const { store } = await openStore({ setNoteTags }, [
      summary({ ...A, tags: ['casa'] }),
      summary({ ...B, tags: ['Urgente'] })
    ])
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkAddTag('#urgente')

    expect(setNoteTags.mock.calls).toEqual([['A', ['casa', 'urgente']]])
    expect(store.getState().toast?.message).toBe('Tag urgente em 1 nota')
  })

  it('an empty tag adds nothing', async () => {
    const setNoteTags = vi.fn()
    const { store } = await openStore({ setNoteTags })
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkAddTag('  # ')

    expect(setNoteTags).not.toHaveBeenCalled()
  })

  it('moves the selection to the other tab and clears it', async () => {
    const setNoteSpace = vi.fn(async (id: string) => summary({ id, space: 'study' }))
    const { store } = await openStore({ setNoteSpace })
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkMoveToSpace('study')

    expect(setNoteSpace.mock.calls).toEqual([
      ['A', 'study'],
      ['B', 'study']
    ])
    expect(store.getState().selection).toEqual([])
    expect(store.getState().toast?.message).toBe('2 notas em Estudos')
  })

  it('deletes the selection with a single notice whose undo restores them all', async () => {
    let n = 0
    const deleteNote = vi.fn(async () => ({ trashId: `T${++n}` }))
    const restoreFromTrash = vi.fn(async () => ({
      notes: [A, B, C],
      blocks: [],
      links: [],
      areas: []
    }))
    const { store } = await openStore({ deleteNote, restoreFromTrash })
    store.setState({ links: [{ id: 'L', fromNoteId: 'A', toNoteId: 'B' }], selectedNoteId: 'A' })
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkDelete()

    expect(Object.keys(store.getState().notes)).toEqual(['C'])
    expect(store.getState().links).toEqual([])
    expect(store.getState().selection).toEqual([])
    expect(store.getState().selectedNoteId).toBeNull()
    expect(store.getState().toast).toMatchObject({
      message: '2 notas excluídas',
      undo: { kind: 'trash-many', trashIds: ['T1', 'T2'] }
    })

    await store.getState().undo(store.getState().toast!.undo!)

    expect(restoreFromTrash.mock.calls).toEqual([['T1'], ['T2']])
    expect(Object.keys(store.getState().notes).sort()).toEqual(['A', 'B', 'C'])
  })

  it('a failure in the middle keeps what was deleted undoable and leaves the rest', async () => {
    const deleteNote = vi
      .fn()
      .mockResolvedValueOnce({ trashId: 'T1' })
      .mockRejectedValueOnce(new Error('EROFS: read-only file system'))
    const { store } = await openStore({ deleteNote })
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkDelete()

    expect(Object.keys(store.getState().notes).sort()).toEqual(['B', 'C'])
    expect(store.getState().error).toBeTruthy()
    expect(store.getState().toast?.undo).toEqual({ kind: 'trash-many', trashIds: ['T1'] })
  })

  it('deleting a selection that includes the open note saves and closes the panel first', async () => {
    const order: string[] = []
    const { store } = await openStore({
      readNote,
      saveNote: async () => {
        order.push('save')
        return { ok: true, note: summary({ ...A, hash: 'hA2' }) }
      },
      deleteNote: async (id) => {
        order.push(`delete:${id}`)
        return { trashId: `T${id}` }
      }
    })
    await openAndType(store, 'A')
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkDelete()

    expect(order).toEqual(['save', 'delete:A', 'delete:B'])
    expect(store.getState().panel).toBeNull()
  })

  it('with an unresolved conflict in the open note, nothing is deleted', async () => {
    const deleteNote = vi.fn()
    const { store } = await openStore({
      readNote,
      deleteNote,
      saveNote: async () => ({ ok: false, reason: 'conflict', disk: null })
    })
    await openAndType(store, 'A')
    store.getState().setSelection(['A', 'B'])

    await store.getState().bulkDelete()

    expect(deleteNote).not.toHaveBeenCalled()
    expect(store.getState().notes['A']).toBeDefined()
  })

  it('an empty selection deletes nothing', async () => {
    const deleteNote = vi.fn()
    const { store } = await openStore({ deleteNote })

    await store.getState().bulkDelete()

    expect(deleteNote).not.toHaveBeenCalled()
  })
})

describe('"Organizar" goes through the modes, click after click', () => {
  const moved = (id = 'A') => ({
    notes: [summary({ id, position: { x: 1, y: 1 } })],
    previous: [{ id, position: { x: 0, y: 0 } }]
  })
  const nothing = { notes: [], previous: [] }

  it('each click on the same block asks for the next mode and names it', async () => {
    const arrangeBlock = vi.fn(async () => moved())
    const { store } = await openStore({ arrangeBlock })
    const messages: string[] = []

    for (let i = 0; i < 6; i++) {
      await store.getState().arrangeBlock('B1')
      messages.push(store.getState().toast!.message)
    }

    expect(arrangeBlock.mock.calls.map((c) => (c as unknown[])[1])).toEqual([
      'grid',
      'column',
      'pairs',
      'title',
      'recent',
      'grid'
    ])
    expect(messages).toEqual([
      '1 nota organizada em grade',
      '1 nota organizada em coluna',
      '1 nota organizada em duas colunas',
      '1 nota organizada por título (A–Z)',
      '1 nota organizada pelas mais recentes',
      '1 nota organizada em grade'
    ])
  })

  it('another block, or the whole tab, starts again from the grid', async () => {
    const arrangeBlock = vi.fn(async () => moved())
    const arrangeAll = vi.fn(async () => moved())
    const { store } = await openStore({ arrangeBlock, arrangeAll })

    await store.getState().arrangeBlock('B1')
    await store.getState().arrangeBlock('B1')
    await store.getState().arrangeBlock('B2')
    await store.getState().arrangeAll()
    await store.getState().arrangeAll()

    expect(arrangeBlock.mock.calls).toEqual([
      ['B1', 'grid'],
      ['B1', 'column'],
      ['B2', 'grid']
    ])
    expect(arrangeAll.mock.calls).toEqual([
      ['notes', 'grid'],
      ['notes', 'column']
    ])
  })

  it('skips a mode that would move nothing: the first click already changes something', async () => {
    const arrangeAll = vi.fn(async (_space: string, mode?: string) =>
      mode === 'grid' ? nothing : moved()
    )
    const { store } = await openStore({ arrangeAll })

    await store.getState().arrangeAll()

    expect(arrangeAll.mock.calls.map((c) => c[1])).toEqual(['grid', 'column'])
    expect(store.getState().toast?.message).toBe('1 nota organizada em coluna')

    await store.getState().arrangeAll()
    expect(arrangeAll.mock.calls.at(-1)?.[1]).toBe('pairs')
  })

  it('when no mode moves anything (a single note), it says so after trying each once', async () => {
    const arrangeAll = vi.fn(async () => nothing)
    const { store } = await openStore({ arrangeAll })

    await store.getState().arrangeAll()

    expect(arrangeAll).toHaveBeenCalledTimes(5)
    expect(store.getState().toast?.message).toMatch(/já estão organizadas/)
    expect(store.getState().toast?.undo).toBeUndefined()
  })

  it('"Desfazer" puts back the positions from before that click only', async () => {
    const placeNotes = vi.fn(async () => [summary({ id: 'A', position: { x: 0, y: 0 } })])
    const { store } = await openStore({ arrangeAll: async () => moved(), placeNotes })
    await store.getState().arrangeAll()

    await store.getState().undo(store.getState().toast!.undo!)

    expect(placeNotes).toHaveBeenCalledWith([{ id: 'A', position: { x: 0, y: 0 } }])
    expect(store.getState().notes['A']?.position).toEqual({ x: 0, y: 0 })
  })

  it('a failure shows the error and the next click tries the same mode again', async () => {
    const arrangeAll = vi
      .fn()
      .mockRejectedValueOnce(new Error('EROFS: read-only file system'))
      .mockResolvedValue(moved())
    const { store } = await openStore({ arrangeAll })

    await store.getState().arrangeAll()
    expect(store.getState().error).toBeTruthy()
    await store.getState().arrangeAll()

    expect(arrangeAll.mock.calls.map((c) => c[1])).toEqual(['grid', 'grid'])
  })
})
