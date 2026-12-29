import { describe, expect, it, vi } from 'vitest'
import type { BoardSummary, NoteSummary } from '../../../core/board'
import type { SearchResponse, SearchResult } from '../../../core/search'
import type { SemanticStatus } from '../../../core/semantic'
import type { Block, Link } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { emptyStats } from './testing'

const block: Block = { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#f6c344' }

function note(over: Partial<NoteSummary> = {}): NoteSummary {
  return {
    id: 'N1',
    fileName: 'N1-oi.txt',
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '2026-11-03T00:00:00.000Z',
    updatedAt: '2026-11-03T00:00:00.000Z',
    title: 'Oi',
    hash: 'h-oi',
    words: 1,
    checks: null,
    preview: '',
    long: false,
    color: null,
    icon: null,
    highlightDate: null,
    space: 'notes',
    ...over
  }
}

let emitBoardChanged: (snapshot: BoardSummary) => void = () => {}

function response(results: SearchResult[], warnings: string[] = []): SearchResponse {
  return {
    results,
    matches: results.map((r) => ({ noteId: r.noteId, match: r.match })),
    total: results.length,
    warnings
  }
}
let emitSemantic: (status: SemanticStatus) => void = () => {}

function fakeApi(over: Partial<NotePlotApi> = {}): NotePlotApi {
  const fail = async (): Promise<never> => {
    throw new Error('não esperado')
  }
  return {
    getAppInfo: async () => ({ name: 'note-plot', version: '1', platform: 'linux' }),
    getStartup: async () => ({ kind: 'choose', reason: 'first-run' }),
    pickFolder: async () => null,
    openFolder: async (folder) => ({
      ok: true,
      folder,
      snapshot: { notes: [note()], blocks: [block], links: [], areas: [] }
    }),
    createNote: fail,
    readNote: async () => ({ text: 'Oi', hash: 'h-oi' }),
    saveNote: fail,
    copyNote: fail,
    getTemplateVars: fail,
    setNoteStyle: fail,
    setNoteTags: fail,
    duplicateNote: fail,
    toggleNoteCheck: fail,
    listNoteVersions: fail,
    readNoteVersion: fail,
    restoreNoteVersion: fail,
    setNoteHighlights: fail,
    getToday: async () => '2026-11-04',
    setNoteTitle: fail,
    moveNote: fail,
    addNoteCategory: fail,
    arrangeBlock: fail,
    arrangeAll: fail,
    placeNotes: fail,
    removeNoteCategory: fail,
    moveNoteCategory: fail,
    createBlock: fail,
    updateBlock: fail,
    moveBlock: fail,
    createArea: fail,
    updateArea: fail,
    moveArea: fail,
    growAreas: async () => [],
    arrangeArea: fail,
    deleteArea: fail,
    createLink: fail,
    removeLink: fail,
    search: fail,
    setNoteSpace: fail,
    deleteNote: fail,
    deleteBlock: fail,
    restoreFromTrash: fail,
    listTrash: async () => [],
    emptyTrash: fail,
    getStudyQueue: async () => [],
    getStudySections: async () => ({}),
    getStudySelection: async () => [],
    getStudyStats: async () => emptyStats(),
    getStudyCard: fail,
    getMemoryMap: async () => ({}),
    getStudyBadges: async () => ({}),
    reviewCard: fail,
    undoReview: async () => null,
    suspendCard: fail,
    buryCard: fail,
    getStudySettings: fail,
    setStudySettings: fail,
    getPhoneSync: fail,
    setPhoneSync: fail,
    syncPhone: fail,
    getSemanticStatus: async () => ({ state: 'idle' }),
    getRecentFolders: async () => [],
    getUpdateStatus: async () => ({ state: 'disabled' }),
    installUpdate: fail,
    getAiStatus: async () => ({ state: 'idle' }),
    stopAiMode: fail,
    copyAiPrompt: fail,
    getTheme: vi.fn(async () => 'system' as const),
    setTheme: vi.fn(async () => {}),
    openExternal: fail,
    on: (event, listener) => {
      if (event === 'boardChanged') emitBoardChanged = listener as typeof emitBoardChanged
      else if (event === 'semanticStatus') emitSemantic = listener as typeof emitSemantic
      return () => {}
    },
    ...over
  }
}

describe('init', () => {
  it('starts in the loading screen', () => {
    expect(createBoardStore(fakeApi()).getState().screen).toEqual({ kind: 'loading' })
  })

  it('shows the folder chooser on first run', async () => {
    const store = createBoardStore(fakeApi())
    await store.getState().init()
    expect(store.getState().screen).toEqual({ kind: 'choose', reason: 'first-run' })
  })

  it('opens the last folder automatically', async () => {
    const store = createBoardStore(
      fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }) })
    )

    await store.getState().init()

    expect(store.getState().screen).toEqual({ kind: 'board', folder: '/notas' })
    expect(store.getState().notes).toEqual({ N1: note() })
    expect(store.getState().blocks).toEqual({ B1: block })
  })

  it('warns when the last folder is missing', async () => {
    const store = createBoardStore(
      fakeApi({
        getStartup: async () => ({ kind: 'choose', reason: 'missing', missingFolder: 'G:/x' })
      })
    )

    await store.getState().init()

    expect(store.getState().screen).toEqual({
      kind: 'choose',
      reason: 'missing',
      missingFolder: 'G:/x'
    })
  })
})

describe('chooseFolder', () => {
  it('stays on the chooser when the dialog is cancelled', async () => {
    const store = createBoardStore(fakeApi())
    await store.getState().init()

    await store.getState().chooseFolder()

    expect(store.getState().screen.kind).toBe('choose')
  })

  it('opens the picked folder', async () => {
    const store = createBoardStore(fakeApi({ pickFolder: async () => '/escolhida' }))
    await store.getState().init()

    await store.getState().chooseFolder()

    expect(store.getState().screen).toEqual({ kind: 'board', folder: '/escolhida' })
  })

  it('reports a picked folder that vanished', async () => {
    const store = createBoardStore(
      fakeApi({
        pickFolder: async () => '/sumiu',
        openFolder: async (folder) => ({ ok: false, reason: 'missing', folder })
      })
    )

    await store.getState().chooseFolder()

    expect(store.getState().screen).toEqual({
      kind: 'choose',
      reason: 'missing',
      missingFolder: '/sumiu'
    })
  })
})

describe('board actions', () => {
  async function openStore(over: Partial<NotePlotApi>) {
    const store = createBoardStore(
      fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }), ...over })
    )
    await store.getState().init()
    return store
  }

  it('creates a free note at a position', async () => {
    const created = note({ id: 'N2', position: { x: 5, y: 5 }, title: '' })
    const createNote = vi.fn().mockResolvedValue(created)
    const store = await openStore({ createNote })

    await store.getState().createNote({ x: 5, y: 5 })

    expect(createNote).toHaveBeenCalledWith({ position: { x: 5, y: 5 }, space: 'notes' })
    expect(store.getState().notes.N2).toEqual(created)
  })

  it('adds a note to a block', async () => {
    const created = note({ id: 'N2', categoryIds: ['B1'] })
    const createNote = vi.fn().mockResolvedValue(created)
    const store = await openStore({ createNote })

    await store.getState().addNoteToBlock('B1')

    expect(createNote).toHaveBeenCalledWith({ categoryIds: ['B1'] })
    expect(store.getState().notes.N2?.categoryIds).toEqual(['B1'])
  })

  it('moves a note optimistically before the save finishes', async () => {
    let finish: (v: NoteSummary) => void = () => {}
    const moveNote = vi.fn(() => new Promise<NoteSummary>((r) => (finish = r)))
    const store = await openStore({ moveNote })

    const pending = store.getState().moveNote('N1', { x: 9, y: 9 })
    expect(store.getState().notes.N1?.position).toEqual({ x: 9, y: 9 })

    finish(note({ position: { x: 9, y: 9 } }))
    await pending
    expect(moveNote).toHaveBeenCalledWith('N1', { x: 9, y: 9 })
  })

  it('reverts the move and shows an error when saving fails', async () => {
    const store = await openStore({ moveNote: vi.fn().mockRejectedValue(new Error('disco cheio')) })

    await store.getState().moveNote('N1', { x: 9, y: 9 })

    expect(store.getState().notes.N1?.position).toEqual({ x: 0, y: 0 })
    expect(store.getState().error).toMatch(/disco cheio/)
  })

  it('creates, renames and moves blocks', async () => {
    const created: Block = { ...block, id: 'B2', name: 'Nova categoria' }
    const createBlock = vi.fn().mockResolvedValue(created)
    const updateBlock = vi.fn(async (id: string, patch: Partial<Block>) => ({
      ...created,
      ...patch,
      id
    }))
    const moveBlock = vi.fn(async (id: string, position: { x: number; y: number }) => ({
      block: { ...created, name: 'Trabalho', id, position },
      notes: []
    }))
    const store = await openStore({ createBlock, updateBlock, moveBlock })

    await store.getState().createBlock({ x: 1, y: 2 })
    await store.getState().renameBlock('B2', 'Trabalho')
    await store.getState().moveBlock('B2', { x: 3, y: 4 })

    expect(createBlock).toHaveBeenCalledWith({
      name: 'Nova categoria',
      position: { x: 1, y: 2 },
      space: 'notes'
    })
    expect(store.getState().blocks.B2).toMatchObject({ name: 'Trabalho', position: { x: 3, y: 4 } })
  })

  it('ignores an empty block name', async () => {
    const updateBlock = vi.fn()
    const store = await openStore({ updateBlock })

    await store.getState().renameBlock('B1', '   ')

    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('clears the error', async () => {
    const store = await openStore({ moveNote: vi.fn().mockRejectedValue(new Error('x')) })
    await store.getState().moveNote('N1', { x: 1, y: 1 })

    store.getState().dismissError()

    expect(store.getState().error).toBeNull()
  })
})

describe('Phase 2 actions', () => {
  async function openStore(over: Partial<NotePlotApi>) {
    const store = createBoardStore(
      fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }), ...over })
    )
    await store.getState().init()
    return store
  }

  it('applies the position the main process decided after a move', async () => {
    const store = await openStore({
      moveNote: vi.fn().mockResolvedValue(note({ position: { x: 240, y: 0 } }))
    })

    await store.getState().moveNote('N1', { x: 10, y: 10 })

    expect(store.getState().notes.N1?.position).toEqual({ x: 240, y: 0 })
  })

  it('moving a block also moves the notes the main process returned', async () => {
    const moveBlock = vi.fn().mockResolvedValue({
      block: { ...block, position: { x: 100, y: 0 } },
      notes: [note({ categoryIds: ['B1'], position: { x: 100, y: 100 } })]
    })
    const store = await openStore({ moveBlock })

    await store.getState().moveBlock('B1', { x: 100, y: 0 })

    expect(moveBlock).toHaveBeenCalledWith('B1', { x: 100, y: 0 })
    expect(store.getState().blocks.B1?.position).toEqual({ x: 100, y: 0 })
    expect(store.getState().notes.N1?.position).toEqual({ x: 100, y: 100 })
  })

  it('reverts a block move that failed', async () => {
    const store = await openStore({ moveBlock: vi.fn().mockRejectedValue(new Error('falhou')) })

    await store.getState().moveBlock('B1', { x: 100, y: 0 })

    expect(store.getState().blocks.B1?.position).toEqual({ x: 0, y: 0 })
    expect(store.getState().error).toMatch(/falhou/)
  })

  it('organizes a block: notes move, and the notice can undo it', async () => {
    const arranged = note({ categoryIds: ['B1'], position: { x: 0, y: 100 } })
    const previous = [{ id: 'N1', position: { x: 0, y: 0 } }]
    const arrangeBlock = vi.fn().mockResolvedValue({ notes: [arranged], previous })
    const placeNotes = vi.fn().mockResolvedValue([note({ position: { x: 0, y: 0 } })])
    const store = await openStore({ arrangeBlock, placeNotes })

    await store.getState().arrangeBlock('B1')

    expect(arrangeBlock).toHaveBeenCalledWith('B1', 'grid')
    expect(store.getState().toast?.message).toBe('1 nota organizada em grade')
    expect(store.getState().notes.N1?.position).toEqual({ x: 0, y: 100 })
    const toast = store.getState().toast!
    expect(toast).toMatchObject({ undo: { kind: 'layout', positions: previous } })

    await store.getState().undo(toast.undo!)

    expect(placeNotes).toHaveBeenCalledWith(previous)
    expect(store.getState().notes.N1?.position).toEqual({ x: 0, y: 0 })
  })

  it('organizes the whole tab that is open', async () => {
    const arrangeAll = vi.fn().mockResolvedValue({ notes: [], previous: [] })
    const store = await openStore({ arrangeAll })

    await store.getState().arrangeAll()

    expect(arrangeAll).toHaveBeenCalledWith('notes', 'grid')
  })

  it('organizing when everything is already in place says so, without "Desfazer"', async () => {
    const arrangeAll = vi.fn().mockResolvedValue({ notes: [], previous: [] })
    const store = await openStore({ arrangeAll })

    await store.getState().arrangeAll()

    expect(store.getState().toast?.message).toMatch(/já/i)
    expect(store.getState().toast?.undo).toBeUndefined()
  })

  it('undo of a deletion goes through the trash', async () => {
    const restoreFromTrash = vi
      .fn()
      .mockResolvedValue({ notes: [note()], blocks: [block], links: [], areas: [] })
    const store = await openStore({ restoreFromTrash })

    await store.getState().undo({ kind: 'trash', trashId: 'T9' })

    expect(restoreFromTrash).toHaveBeenCalledWith('T9')
  })

  it('puts a note in a block', async () => {
    const added = note({ categoryIds: ['B1'], position: { x: 0, y: 100 } })
    const addNoteCategory = vi.fn().mockResolvedValue(added)
    const store = await openStore({ addNoteCategory })

    await store.getState().addNoteCategory('N1', 'B1')

    expect(addNoteCategory).toHaveBeenCalledWith('N1', 'B1')
    expect(store.getState().notes.N1).toEqual(added)
  })

  it('takes a note out of a block', async () => {
    const removed = note({ categoryIds: [] })
    const removeNoteCategory = vi.fn().mockResolvedValue(removed)
    const store = await openStore({ removeNoteCategory })

    await store.getState().removeNoteCategory('N1', 'B1')

    expect(removeNoteCategory).toHaveBeenCalledWith('N1', 'B1')
    expect(store.getState().notes.N1).toEqual(removed)
  })

  it('moves a note from one block to another', async () => {
    const moved = note({ categoryIds: ['B2'], position: { x: 3000, y: 100 } })
    const moveNoteCategory = vi.fn().mockResolvedValue(moved)
    const store = await openStore({ moveNoteCategory })

    await store.getState().moveNoteCategory('N1', 'B1', 'B2')

    expect(moveNoteCategory).toHaveBeenCalledWith('N1', 'B1', 'B2')
    expect(store.getState().notes.N1).toEqual(moved)
  })

  it('a failed category change shows the error and keeps the note as it was', async () => {
    const store = await openStore({
      addNoteCategory: vi.fn().mockRejectedValue(new Error('O bloco é de outro espaço'))
    })

    await store.getState().addNoteCategory('N1', 'B1')

    expect(store.getState().notes.N1?.categoryIds).toEqual([])
    expect(store.getState().error).toMatch(/outro espaço/)
  })

  it('adds a link once, even if the main process returns an existing one', async () => {
    const link: Link = { id: 'L1', fromNoteId: 'N1', toNoteId: 'N2' }
    const store = await openStore({ createLink: vi.fn().mockResolvedValue(link) })

    await store.getState().createLink('N1', 'N2')
    await store.getState().createLink('N2', 'N1')

    expect(store.getState().links).toEqual([link])
  })

  it('removes a link right away and restores it if saving fails', async () => {
    const link: Link = { id: 'L1', fromNoteId: 'N1', toNoteId: 'N2' }
    let fail: (e: Error) => void = () => {}
    const store = await openStore({
      createLink: vi.fn().mockResolvedValue(link),
      removeLink: vi.fn(() => new Promise<void>((_r, reject) => (fail = reject)))
    })
    await store.getState().createLink('N1', 'N2')

    const pending = store.getState().removeLink('L1')
    expect(store.getState().links).toEqual([])

    fail(new Error('sem permissão'))
    await pending
    expect(store.getState().links).toEqual([link])
  })

  it('applies a snapshot pushed by the main process (external change)', async () => {
    const store = await openStore({})
    const external = note({ id: 'N9', title: 'De fora' })

    emitBoardChanged({ notes: [external], blocks: [], links: [], areas: [] })

    expect(store.getState().notes).toEqual({ N9: external })
    expect(store.getState().blocks).toEqual({})
  })

  it('ignores pushed snapshots while no folder is open', async () => {
    const store = createBoardStore(fakeApi())
    await store.getState().init()

    emitBoardChanged({ notes: [note()], blocks: [], links: [], areas: [] })

    expect(store.getState().notes).toEqual({})
  })
})

describe('search', () => {
  const result = (noteId: string) => ({
    noteId,
    title: noteId,
    titleHighlights: [],
    snippet: '',
    snippetHighlights: [],
    categoryName: null,
    score: 1,
    match: 'text' as const
  })

  async function openStore(over: Partial<NotePlotApi>) {
    const store = createBoardStore(
      fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }), ...over })
    )
    await store.getState().init()
    return store
  }

  it('starts with no active search', async () => {
    const store = await openStore({})
    expect(store.getState().search).toEqual({
      query: '',
      results: null,
      matches: [],
      total: 0,
      warnings: []
    })
  })

  it('searches on every change of the query', async () => {
    const search = vi.fn(async (q: string) => response([result(q)], []))
    const store = await openStore({ search })

    await store.getState().setSearchQuery('l')
    await store.getState().setSearchQuery('lu')

    expect(search.mock.calls.map(([q]) => q)).toEqual(['l', 'lu'])
    expect(store.getState().search.results).toEqual([result('lu')])
  })

  it('a blank query ends the search without calling the main process', async () => {
    const search = vi.fn(async () => response([result('N1')], []))
    const store = await openStore({ search })
    await store.getState().setSearchQuery('luz')

    await store.getState().setSearchQuery('   ')

    expect(search).toHaveBeenCalledTimes(1)
    expect(store.getState().search.results).toBeNull()
  })

  it('ignores a slow answer to an older query', async () => {
    const resolvers: Record<string, (r: SearchResponse) => void> = {}
    const search = vi.fn((q: string) => new Promise<SearchResponse>((r) => (resolvers[q] = r)))
    const store = await openStore({ search })

    const first = store.getState().setSearchQuery('l')
    const second = store.getState().setSearchQuery('lu')
    resolvers['lu']!(response([result('NEW')], []))
    await second
    resolvers['l']!(response([result('OLD')], []))
    await first

    expect(store.getState().search.results).toEqual([result('NEW')])
  })

  it('exposes parser warnings', async () => {
    const store = await openStore({
      search: async () => response([], ['Data inválida em data:x'])
    })

    await store.getState().setSearchQuery('data:x')

    expect(store.getState().search.warnings).toEqual(['Data inválida em data:x'])
  })

  it('re-runs the search when the board changes', async () => {
    const search = vi.fn(async () => response([result('N1')], []))
    const store = await openStore({ search })
    await store.getState().setSearchQuery('luz')

    emitBoardChanged({
      notes: [note({ title: 'luz', hash: 'h-luz' })],
      blocks: [],
      links: [],
      areas: []
    })

    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2))
  })

  it('clearSearch resets everything', async () => {
    const store = await openStore({
      search: async () => response([result('N1')], ['w'])
    })
    await store.getState().setSearchQuery('luz')

    store.getState().clearSearch()

    expect(store.getState().search).toEqual({
      query: '',
      results: null,
      matches: [],
      total: 0,
      warnings: []
    })
  })

  it('focusNote issues a new request each time, even for the same note', async () => {
    const store = await openStore({})

    store.getState().focusNote('N1')
    const first = store.getState().focus
    store.getState().focusNote('N1')

    expect(first?.nodeId).toBe('N1')
    expect(store.getState().focus?.seq).toBe(first!.seq + 1)
  })

  it('reports a search failure', async () => {
    const store = await openStore({ search: vi.fn().mockRejectedValue(new Error('índice')) })

    await store.getState().setSearchQuery('luz')

    expect(store.getState().error).toMatch(/índice/)
  })
})

describe('semantic status', () => {
  const openApi = (over: Partial<NotePlotApi> = {}) =>
    fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }), ...over })

  it('starts with the status known by the main process', async () => {
    const store = createBoardStore(
      openApi({ getSemanticStatus: async () => ({ state: 'ready', count: 3 }) })
    )
    await store.getState().init()
    expect(store.getState().semantic).toEqual({ state: 'ready', count: 3 })
  })

  it('follows status events', async () => {
    const store = createBoardStore(openApi())
    await store.getState().init()

    emitSemantic({ state: 'loading-model', progress: 0.4 })

    expect(store.getState().semantic).toEqual({ state: 'loading-model', progress: 0.4 })
  })

  it('re-runs an active search once meaning search becomes ready', async () => {
    const search = vi.fn(async () => response([], []))
    const store = createBoardStore(openApi({ search }))
    await store.getState().init()
    await store.getState().setSearchQuery('eletricidade')

    emitSemantic({ state: 'indexing', done: 1, total: 2 })
    emitSemantic({ state: 'ready', count: 2 })

    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2))
  })
})

describe('recent folders and new-note editing', () => {
  const openApi = (over: Partial<NotePlotApi> = {}) =>
    fakeApi({ getStartup: async () => ({ kind: 'open', folder: '/notas' }), ...over })

  it('loads the recent folders on start and after opening one', async () => {
    const getRecentFolders = vi
      .fn()
      .mockResolvedValueOnce([{ folder: '/notas', exists: true }])
      .mockResolvedValue([
        { folder: '/outra', exists: true },
        { folder: '/notas', exists: true }
      ])
    const store = createBoardStore(openApi({ getRecentFolders }))
    await store.getState().init()

    await store.getState().openFolder('/outra')

    expect(store.getState().screen).toEqual({ kind: 'board', folder: '/outra' })
    expect(store.getState().recentFolders.map((r) => r.folder)).toEqual(['/outra', '/notas'])
  })

  it('opening a recent folder that is gone shows the missing-folder screen', async () => {
    const store = createBoardStore(
      openApi({
        openFolder: async (folder) =>
          folder === '/sumiu'
            ? { ok: false, reason: 'missing', folder }
            : { ok: true, folder, snapshot: { notes: [], blocks: [], links: [], areas: [] } }
      })
    )
    await store.getState().init()

    await store.getState().openFolder('/sumiu')

    expect(store.getState().screen).toEqual({
      kind: 'choose',
      reason: 'missing',
      missingFolder: '/sumiu'
    })
  })
})

it('keeps every match for the canvas and the total for the count', async () => {
  const store = createBoardStore(
    fakeApi({
      getStartup: async () => ({ kind: 'open', folder: '/notas' }),
      search: async () => ({
        results: [],
        matches: [
          { noteId: 'A', match: 'text' },
          { noteId: 'B', match: 'semantic' }
        ],
        total: 2,
        warnings: []
      })
    })
  )
  await store.getState().init()

  await store.getState().setSearchQuery('x')

  expect(store.getState().search).toMatchObject({
    total: 2,
    matches: [{ noteId: 'A' }, { noteId: 'B' }]
  })
})
