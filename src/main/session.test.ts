import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { AiStatus } from '../core/aiBridge'
import { createBoard, type BoardSummary } from '../core/board'
import { createSearch } from '../core/search'
import type { SemanticHit, SemanticIndex, SemanticStatus } from '../core/semantic'
import {
  FakeScheduler,
  MemoryConfigStore,
  FakeUpdater,
  NaiveTextIndex,
  memoryStudy
} from '../core/testing/memory'
import { createUpdates } from '../core/update'
import { SyncError } from '../core/sync'
import { NO_BLOCK } from '../core/study'
import { createStudy } from '../core/studyService'
import type { LocalConfig } from '../core/model'
import type { FolderChange, FolderWatcher, LocalConfigStore } from '../core/ports'
import {
  MemoryAiChannel,
  MemoryNoteRepository,
  MemoryRemote,
  memoryMetadata
} from '../core/testing/memory'
import { open as openSealed } from '../core/seal'
import { parseSnapshot } from '../core/phoneSnapshot'
import { createUlid } from '../core/ulid'
import { FsNoteRepository } from './adapters/FsNoteRepository'
import { fsMetadata } from './adapters/FsEntityRepository'
import { JsonLocalConfigStore } from './adapters/JsonLocalConfigStore'
import { folderExists } from './adapters/folderExists'
import { useTempDir } from './adapters/testing'
import { FsrsScheduler } from '../shared/FsrsScheduler'
import { createMathChecker } from '../shared/math'
import { createSession, type SessionDeps } from './session'

class MemoryConfig implements LocalConfigStore {
  constructor(public config: LocalConfig = { lastFolder: null, recentFolders: [] }) {}
  async load() {
    return structuredClone(this.config)
  }
  async save(config: LocalConfig) {
    this.config = structuredClone(config)
  }
}

class FakeWatcher implements FolderWatcher {
  watching: { folder: string; onChange: (c: FolderChange) => void; stop: Mock<() => void> }[] = []
  watch(folder: string, onChange: (c: FolderChange) => void) {
    const stop = vi.fn<() => void>()
    this.watching.push({ folder, onChange, stop })
    return stop
  }
  trigger(change: FolderChange = { kind: 'rescan' }) {
    this.watching.at(-1)!.onChange(change)
  }
}

describe('AI mode through the session', () => {
  async function aiSession() {
    const channel = new MemoryAiChannel()
    const watcher = new FakeWatcher()
    const statuses: AiStatus[] = []
    const notify = vi.fn<(snapshot: BoardSummary) => void>()
    const clipboard: string[] = []
    const repo = new MemoryNoteRepository()
    const session = createSession({
      config: new MemoryConfig(),
      folderExists: async (f) => f !== '/sumiu',
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '9.9.9', platform: 'win32' }),
      watcher,
      notify,
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: (text) => clipboard.push(text),
      createAiChannel: () => channel,
      notifyAi: (status) => statuses.push(status)
    })
    await session.openFolder('C:\\NOTES')

    async function send(id: string, ops: unknown[]) {
      channel.putCommands(JSON.stringify({ id, ops }), Date.now())
      watcher.trigger({ kind: 'ai' })
      await vi.waitFor(() => expect(channel.result()?.['id']).toBe(id))
      return channel.result()!
    }
    return { session, channel, watcher, statuses, notify, clipboard, send, repo }
  }

  const begin = { op: 'begin', agent: 'Claude', task: 'Teste' }

  it('a whole session: on, creates, wires, deletes, off', async () => {
    const { session, statuses, notify, send, repo } = await aiSession()

    await send('1', [begin])
    expect(await session.getAiStatus()).toMatchObject({ state: 'active', agent: 'Claude' })

    const work = await send('2', [
      { op: 'createBlock', ref: 'b', name: 'Receitas' },
      { op: 'createNote', ref: 'a', title: 'Bolo', text: 'Farinha', blocks: ['b'], color: 'azul' },
      { op: 'createNote', ref: 'c', title: 'Sopa', text: 'Agua', blocks: ['b'] },
      { op: 'link', from: 'a', to: 'c' },
      { op: 'setHighlight', id: 'a', date: '2030-01-01' },
      { op: 'deleteNote', id: 'c' }
    ])
    expect(work).toMatchObject({ ok: true })

    const shown = notify.mock.lastCall![0]
    expect(shown.notes.map((n) => n.title)).toEqual(['Bolo'])
    expect(shown.notes[0]).toMatchObject({ color: 'azul', highlightDate: '2030-01-01' })
    expect(shown.blocks.map((b) => b.name)).toEqual(['Receitas'])
    expect(shown.links).toEqual([])
    expect([...repo.files.values()]).toEqual(['Farinha'])

    await send('3', [{ op: 'end', summary: 'Feito' }])
    expect(statuses.at(-1)).toMatchObject({
      state: 'idle',
      last: { agent: 'Claude', actions: 6, summary: 'Feito', reason: 'finished' }
    })
  })

  it('tells the window where to look, after it can already see the item', async () => {
    const channel = new MemoryAiChannel()
    const watcher = new FakeWatcher()
    const events: string[] = []
    const session = createSession({
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'n', version: '1', platform: 'linux' }),
      watcher,
      notify: (snapshot) => events.push(`board:${snapshot.notes.length}`),
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      createAiChannel: () => channel,
      notifyAiFocus: (target) => events.push(`focus:${target.kind}`)
    })
    await session.openFolder('/notas')

    channel.putCommands(
      JSON.stringify({
        id: '1',
        ops: [begin, { op: 'createNote', title: 'Bolo' }]
      }),
      Date.now()
    )
    watcher.trigger({ kind: 'ai' })
    await vi.waitFor(() => expect(channel.result()?.['id']).toBe('1'))

    expect(events).toEqual(['board:1', 'focus:node'])
  })

  it('board.json maps what the AI just did', async () => {
    const { channel, send } = await aiSession()
    await send('1', [begin])
    await send('2', [{ op: 'createNote', title: 'Bolo', text: 'x' }])

    const board = channel.board()!
    expect(board['notes']).toMatchObject([{ title: 'Bolo', words: 1 }])
    expect(board['today']).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('board.json lists the trash, so a deletion can be undone', async () => {
    const { channel, send } = await aiSession()
    await send('1', [begin])
    await send('2', [
      { op: 'createNote', ref: 'n', title: 'Bolo', text: 'x' },
      { op: 'deleteNote', id: 'n' }
    ])
    const trash = channel.board()!['trash'] as { id: string; title: string }[]
    expect(trash).toMatchObject([{ title: 'Bolo' }])

    await send('3', [{ op: 'restore', trashId: trash[0]!.id }])
    expect(channel.board()!['notes']).toMatchObject([{ title: 'Bolo' }])
  })

  it('search finds notes for the AI', async () => {
    const { send } = await aiSession()
    await send('1', [begin])
    const result = await send('2', [
      { op: 'createNote', title: 'Bolo de cenoura', text: 'x' },
      { op: 'search', query: 'cenoura' }
    ])
    expect(result).toMatchObject({
      results: [{}, { total: 1, results: [{ title: 'Bolo de cenoura' }] }]
    })
  })

  it('a failed operation leaves the earlier ones done', async () => {
    const { notify, send } = await aiSession()
    await send('1', [begin])
    const result = await send('2', [
      { op: 'createNote', title: 'Bolo', text: 'x' },
      { op: 'deleteNote', id: 'NAO-EXISTE' }
    ])
    expect(result).toMatchObject({ ok: false, skipped: 0 })
    expect(notify.mock.lastCall![0].notes).toHaveLength(1)
  })

  it('an edit made straight in the .txt refreshes the map during a session', async () => {
    const { channel, watcher, send, repo } = await aiSession()
    await send('1', [begin])
    await send('2', [{ op: 'createNote', title: 'Bolo', text: 'antes' }])
    const before = (channel.board()!['notes'] as { hash: string }[])[0]!.hash
    const [fileName] = [...repo.files.keys()]

    repo.files.set(fileName!, 'depois de editar')
    watcher.trigger({ kind: 'note', fileName: fileName! })

    await vi.waitFor(() =>
      expect((channel.board()!['notes'] as { hash: string }[])[0]!.hash).not.toBe(before)
    )
  })

  it('the user can stop AI mode from the window', async () => {
    const { session, send } = await aiSession()
    await send('1', [begin])

    await session.stopAiMode()

    expect(await session.getAiStatus()).toMatchObject({ state: 'idle' })
    const late = await send('2', [{ op: 'createNote', title: 'x', text: '' }])
    expect(String(late['error'])).toMatch(/user stopped/i)
  })

  it('opening another folder turns AI mode off', async () => {
    const { session, statuses, send } = await aiSession()
    await send('1', [begin])
    await session.openFolder('C:\\OUTRA')
    expect(statuses.at(-1)).toEqual({ state: 'idle' })
  })

  it('trying a missing folder keeps the AI session of the open one', async () => {
    const { session, send } = await aiSession()
    await send('1', [begin])
    await session.openFolder('/sumiu')
    expect(await session.getAiStatus()).toMatchObject({ state: 'active' })
  })

  it('copyAiPrompt puts the open folder in the clipboard', async () => {
    const { session, clipboard } = await aiSession()

    const { words } = await session.copyAiPrompt()

    expect(clipboard[0]).toContain('C:\\NOTES\\.noteplot\\ai\\commands.json')
    expect(clipboard[0]).toContain('9.9.9')
    expect(words).toBeGreaterThan(500)
  })

  it('copyAiPrompt from the study tab copies the flashcard prompt, same folder', async () => {
    const { session, clipboard } = await aiSession()

    const { words } = await session.copyAiPrompt('study')

    expect(clipboard[0]).toContain('C:\\NOTES\\.noteplot\\ai\\commands.json')
    expect(clipboard[0]).toContain('# Note Plot: flashcard guide')
    expect(clipboard[0]).toContain('# Note Plot: guide for AI assistants')
    expect(words).toBeGreaterThan(3000)
  })

  it('copyAiPrompt from the notes tab, or with no tab, copies the notes prompt', async () => {
    const { session, clipboard } = await aiSession()

    await session.copyAiPrompt('notes')
    await session.copyAiPrompt()

    for (const copied of clipboard) {
      expect(copied).toContain('You are helping the user with their notes')
      expect(copied).not.toContain('flashcard guide')
    }
    expect(clipboard[0]).toBe(clipboard[1])
  })

  it('copyAiPrompt treats anything other than study as the notes tab', async () => {
    const { session, clipboard } = await aiSession()
    await session.copyAiPrompt('qualquer' as never)
    expect(clipboard[0]).not.toContain('flashcard guide')
  })

  it('copyAiPrompt still copies when the folder cannot be written', async () => {
    const { session, channel, clipboard } = await aiSession()
    channel.writeGuide = async () => {
      throw Object.assign(new Error('somente leitura'), { code: 'EROFS' })
    }
    await session.copyAiPrompt()
    expect(clipboard).toHaveLength(1)
  })

  it('opening a folder writes the guide there', async () => {
    const { channel } = await aiSession()
    await vi.waitFor(() => expect(channel.guide).toContain('Note Plot'))
  })

  it('without a channel the feature is off, and the rest works', async () => {
    const session = createSession({
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'n', version: '1', platform: 'linux' }),
      watcher: new FakeWatcher(),
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {}
    })
    await session.openFolder('/notas')
    expect(await session.getAiStatus()).toEqual({ state: 'idle' })
    await expect(session.stopAiMode()).resolves.toBeUndefined()
  })
})

describe('createSession (fakes)', () => {
  let config: MemoryConfig
  let existing: Set<string>
  let deps: SessionDeps
  let watcher: FakeWatcher
  let files: Map<string, MemoryNoteRepository>
  let notify: Mock<(snapshot: BoardSummary) => void>

  beforeEach(() => {
    config = new MemoryConfig()
    existing = new Set(['/notas', '/outra'])
    watcher = new FakeWatcher()
    files = new Map()
    notify = vi.fn<(snapshot: BoardSummary) => void>()
    deps = {
      config,
      folderExists: async (f) => existing.has(f),
      pickFolder: vi.fn().mockResolvedValue('/notas'),
      openBoard: (folder) => {
        const repo = new MemoryNoteRepository()
        files.set(folder, repo)
        return createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        })
      },
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher,
      notify,
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {}
    }
  })

  it('reports first run when no folder was ever used', async () => {
    await expect(createSession(deps).getStartup()).resolves.toEqual({
      kind: 'choose',
      reason: 'first-run'
    })
  })

  it('reports the last folder as missing when it is gone', async () => {
    config.config = { lastFolder: 'G:/notas', recentFolders: [] }
    await expect(createSession(deps).getStartup()).resolves.toEqual({
      kind: 'choose',
      reason: 'missing',
      missingFolder: 'G:/notas'
    })
  })

  it('opens a folder, remembers it and returns its snapshot', async () => {
    const session = createSession(deps)

    const result = await session.openFolder('/notas')

    expect(result).toEqual({
      ok: true,
      folder: '/notas',
      snapshot: { notes: [], blocks: [], links: [], areas: [] }
    })
    expect(config.config.lastFolder).toBe('/notas')
    await expect(session.getStartup()).resolves.toEqual({ kind: 'open', folder: '/notas' })
  })

  it('refuses to open a missing folder and keeps the config untouched', async () => {
    config.config = { lastFolder: '/notas', recentFolders: ['/notas'] }

    const result = await createSession(deps).openFolder('/sumiu')

    expect(result).toEqual({ ok: false, reason: 'missing', folder: '/sumiu' })
    expect(config.config.lastFolder).toBe('/notas')
  })

  it('lists recent folders, flagging the ones that are gone', async () => {
    config.config = { lastFolder: '/notas', recentFolders: ['/notas', '/sumiu', '/outra'] }

    await expect(createSession(deps).getRecentFolders()).resolves.toEqual([
      { folder: '/notas', exists: true },
      { folder: '/sumiu', exists: false },
      { folder: '/outra', exists: true }
    ])
  })

  it('opening a folder moves it to the top of the recents', async () => {
    config.config = { lastFolder: '/notas', recentFolders: ['/notas', '/outra'] }
    const session = createSession(deps)

    await session.openFolder('/outra')

    expect((await session.getRecentFolders()).map((r) => r.folder)).toEqual(['/outra', '/notas'])
  })

  it('delegates the folder picker', async () => {
    await expect(createSession(deps).pickFolder()).resolves.toBe('/notas')
  })

  it('refuses board changes before a folder is open', async () => {
    await expect(createSession(deps).createNote({ position: { x: 0, y: 0 } })).rejects.toThrow(
      /pasta/i
    )
  })

  it('routes board changes to the open folder', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')

    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'Oi' })
    const moved = await session.moveNote(note.id, { x: 7, y: 8 })

    expect(moved.position).toEqual({ x: 7, y: 8 })
  })

  it('switching folders switches the board', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    await session.createNote({ position: { x: 0, y: 0 } })

    const result = await session.openFolder('/outra')

    expect(result.ok && result.snapshot.notes).toEqual([])
  })
})

describe('createSession (watching)', () => {
  let deps: SessionDeps
  let watcher: FakeWatcher
  let repo: MemoryNoteRepository
  let notify: Mock<(snapshot: BoardSummary) => void>

  beforeEach(() => {
    watcher = new FakeWatcher()
    notify = vi.fn<(snapshot: BoardSummary) => void>()
    deps = {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () => {
        repo = new MemoryNoteRepository()
        return createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        })
      },
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher,
      notify,
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {}
    }
  })

  it('watches the opened folder', async () => {
    await createSession(deps).openFolder('/notas')
    expect(watcher.watching.map((w) => w.folder)).toEqual(['/notas'])
  })

  it('stops watching the previous folder when switching', async () => {
    const session = createSession(deps)
    await session.openFolder('/a')
    await session.openFolder('/b')

    expect(watcher.watching[0]!.stop).toHaveBeenCalledOnce()
    expect(watcher.watching[1]!.stop).not.toHaveBeenCalled()
  })

  it('notifies the window with the new snapshot after an external change', async () => {
    await createSession(deps).openFolder('/notas')
    repo.files.set('externa.txt', 'Vinda de fora')

    watcher.trigger({ kind: 'note', fileName: 'externa.txt' })

    await vi.waitFor(() => expect(notify).toHaveBeenCalledOnce())
    expect(notify.mock.calls[0]![0].notes).toEqual([
      expect.objectContaining({
        fileName: 'externa.txt',
        title: 'externa',
        preview: 'Vinda de fora'
      })
    ])
  })

  it('stays quiet when the change was the app own write', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    await session.createNote({ position: { x: 0, y: 0 }, text: 'Minha' })

    watcher.trigger({ kind: 'note', fileName: 'qualquer.txt' })
    await new Promise((r) => setTimeout(r, 20))

    expect(notify).not.toHaveBeenCalled()
  })

  it('runs reloads and changes one at a time', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    repo.files.set('externa.txt', 'x')

    watcher.trigger()
    const note = await session.createNote({ position: { x: 5000, y: 5000 }, text: 'y' })

    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    const ids = (await session.openFolder('/notas')).ok
    expect(ids).toBe(true)
    expect(note.words).toBe(1)
  })

  it('keeps running if a reload fails', async () => {
    const onError = vi.fn()
    const session = createSession({ ...deps, onError })
    await session.openFolder('/notas')
    repo.stats = async () => {
      throw new Error('drive sumiu')
    }

    watcher.trigger()

    await vi.waitFor(() => expect(onError).toHaveBeenCalled())
    repo.stats = MemoryNoteRepository.prototype.stats.bind(repo)
    await expect(session.createNote({ position: { x: 0, y: 0 } })).resolves.toBeTruthy()
  })

  it('dispose stops the watcher', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')

    session.dispose()

    expect(watcher.watching[0]!.stop).toHaveBeenCalledOnce()
  })

  it('delegates the area actions, with note summaries (no text) where notes move', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 100, y: 100 } })
    const { area, notes } = await session.createArea({ around: [note.id], name: 'Bio' })
    expect(notes).toEqual([])
    expect(area).toMatchObject({ name: 'Bio', space: 'notes' })

    const renamed = await session.updateArea(area.id, { name: 'Biologia', collapsed: true })
    expect(renamed).toMatchObject({ name: 'Biologia', collapsed: true })

    const moved = await session.moveArea(area.id, { x: area.rect.x + 50, y: area.rect.y })
    expect(moved.notes.map((n) => [n.id, n.position.x])).toEqual([[note.id, 150]])
    expect(moved.notes[0]).not.toHaveProperty('text')
    expect(moved.notes[0]).toHaveProperty('preview')

    const dropped = await session.moveNote(note.id, {
      x: moved.areas[0]!.rect.x + moved.areas[0]!.rect.w - 150,
      y: 150
    })
    const grown = await session.growAreas([dropped.id])
    expect(grown).toHaveLength(1)

    const arranged = await session.arrangeArea(area.id)
    expect(arranged.notes[0]).not.toHaveProperty('text')
    expect(arranged.previous).toHaveLength(arranged.notes.length)

    const { trashId } = await session.deleteArea(area.id)
    expect((await session.listTrash())[0]).toMatchObject({ kind: 'area', title: 'Biologia' })
    expect((await session.restoreFromTrash(trashId)).areas).toHaveLength(1)
  })

  it('the board sent to the window after an outside change carries the areas', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    await session.createArea({ rect: { x: 0, y: 0, w: 400, h: 300 } })

    repo.files.set('de-fora.txt', 'escrita por outro editor')
    watcher.trigger()

    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    expect(notify.mock.calls[0]![0].areas).toHaveLength(1)
  })

  it('delegates the Phase 2 board actions', async () => {
    const session = createSession(deps)
    await session.openFolder('/notas')
    const a = await session.createBlock({ name: 'A', position: { x: 0, y: 0 } })
    const b = await session.createBlock({ name: 'B', position: { x: 3000, y: 0 } })
    const n1 = await session.createNote({ categoryIds: [a.id] })
    const n2 = await session.createNote({ position: { x: -3000, y: 0 } })

    expect((await session.moveNoteCategory(n1.id, a.id, b.id)).categoryIds).toEqual([b.id])
    expect((await session.moveBlock(b.id, { x: 3100, y: 0 })).notes).toHaveLength(1)
    expect((await session.addNoteCategory(n2.id, a.id)).categoryIds).toEqual([a.id])
    expect((await session.addNoteCategory(n2.id, b.id)).categoryIds).toEqual([a.id, b.id])
    expect((await session.removeNoteCategory(n2.id, a.id)).categoryIds).toEqual([b.id])

    const arranged = await session.arrangeBlock(b.id)
    expect(arranged.notes.map((n) => n.id).sort()).toEqual([n1.id, n2.id].sort())
    expect(arranged.notes[0]).not.toHaveProperty('text')
    const back = await session.placeNotes(arranged.previous)
    expect(back.map((n) => n.position)).toEqual(arranged.previous.map((p) => p.position))
    const all = await session.arrangeAll('notes')
    expect(all.previous.length).toBe(all.notes.length)
    const link = await session.createLink(n1.id, n2.id)
    await expect(session.removeLink(link.id)).resolves.toBeUndefined()
  })
})

describe('createSession (search)', () => {
  function deps(): SessionDeps & { repo: () => MemoryNoteRepository; watcher: FakeWatcher } {
    let repo = new MemoryNoteRepository()
    const watcher = new FakeWatcher()
    return {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () => {
        repo = new MemoryNoteRepository()
        return createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        })
      },
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher,
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      repo: () => repo
    }
  }

  it('returns no results while no folder is open', async () => {
    await expect(createSession(deps()).search('luz')).resolves.toEqual({
      results: [],
      matches: [],
      total: 0,
      warnings: []
    })
  })

  it('searches the open folder, including notes just created or edited', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'Conta de luz' })

    expect((await session.search('luz')).results.map((r) => r.noteId)).toEqual([note.id])

    await session.saveNote(note.id, 'Conta de água', null)
    expect((await session.search('luz')).results).toEqual([])
    expect((await session.search('agua')).results).toHaveLength(1)
  })

  it('sees notes that arrived from outside', async () => {
    const d = deps()
    const session = createSession(d)
    await session.openFolder('/notas')
    d.repo().files.set('externa.txt', 'Vinda do Windows')

    d.watcher.trigger()
    await vi.waitFor(async () => expect((await session.search('windows')).results).toHaveLength(1))
  })

  it('does not mix notes of the previous folder', async () => {
    const session = createSession(deps())
    await session.openFolder('/a')
    await session.createNote({ position: { x: 0, y: 0 }, text: 'Só na pasta A' })

    await session.openFolder('/b')

    expect((await session.search('pasta')).results).toEqual([])
  })
})

describe('createSession (semantic)', () => {
  class FakeSemantic implements SemanticIndex {
    synced: string[][] = []
    queries: string[] = []
    hits: SemanticHit[] = []
    fail = false
    async sync(notes: { id: string }[]) {
      this.synced.push(notes.map((n) => n.id))
    }
    async search(text: string) {
      this.queries.push(text)
      if (this.fail) throw new Error('modelo travou')
      return this.hits
    }
  }

  let semantics: { folder: string; index: FakeSemantic; emit: (s: SemanticStatus) => void }[]
  let statuses: SemanticStatus[]

  function deps(): SessionDeps {
    semantics = []
    statuses = []
    return {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher: new FakeWatcher(),
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      createSemantic: (folder, onStatus) => {
        const index = new FakeSemantic()
        semantics.push({ folder, index, emit: onStatus })
        return index
      },
      notifySemantic: (s) => statuses.push(s)
    }
  }

  it('indexes the folder when it opens and after each change', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'Oi' })

    await vi.waitFor(() => expect(semantics[0]!.index.synced).toEqual([[], [note.id]]))
  })

  it('adds notes found by meaning to the results', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const lamp = await session.createNote({ position: { x: 0, y: 0 }, text: 'Trocar lâmpada' })
    semantics[0]!.index.hits = [{ id: lamp.id, score: 0.9 }]

    const { results } = await session.search('eletricidade')

    expect(semantics[0]!.index.queries).toEqual(['eletricidade'])
    expect(results).toEqual([expect.objectContaining({ noteId: lamp.id, match: 'semantic' })])
  })

  it('sends only the free text to the semantic index', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')

    await session.search('cat:casa eletricidade tag:x')

    expect(semantics[0]!.index.queries).toEqual(['eletricidade'])
  })

  it('skips the semantic index for very short text', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')

    await session.search('el')

    expect(semantics[0]!.index.queries).toEqual([])
  })

  it('still returns text results if the semantic search fails', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    await session.createNote({ position: { x: 0, y: 0 }, text: 'Conta de luz' })
    semantics[0]!.index.fail = true

    const { results } = await session.search('conta')

    expect(results).toHaveLength(1)
  })

  it('forwards status of the current folder only, and remembers the last one', async () => {
    const session = createSession(deps())
    await session.openFolder('/a')
    await session.openFolder('/b')

    semantics[0]!.emit({ state: 'ready', count: 1 })
    semantics[1]!.emit({ state: 'indexing', done: 1, total: 2 })

    expect(statuses).toEqual([{ state: 'indexing', done: 1, total: 2 }])
    await expect(session.getSemanticStatus()).resolves.toEqual({
      state: 'indexing',
      done: 1,
      total: 2
    })
  })

  it('reports idle before any folder is open', async () => {
    await expect(createSession(deps()).getSemanticStatus()).resolves.toEqual({ state: 'idle' })
  })
})

describe('createSession (large files: summaries, read, save, copy, style)', () => {
  let repo: MemoryNoteRepository
  let clipboard: string[]
  let notified: unknown[]

  function deps(): SessionDeps {
    clipboard = []
    notified = []
    const watcher = new FakeWatcher()
    return {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () => {
        repo = new MemoryNoteRepository()
        return createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        })
      },
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher,
      notify: (s) => notified.push(s),
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: (text) => clipboard.push(text)
    }
  }

  const bigText = 'Prompt de revisão\n' + 'instrução detalhada '.repeat(3000)

  it('the window never receives full texts', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const created = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Prompt de revisão',
      text: bigText
    })

    const reopened = await session.openFolder('/notas')

    expect(created).not.toHaveProperty('text')
    expect(created).toMatchObject({ title: 'Prompt de revisão', long: true, words: 6003 })
    expect(JSON.stringify(reopened).length).toBeLessThan(5000)
  })

  it('reads the full text on demand', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: bigText })

    const read = await session.readNote(note.id)

    expect(read.text).toBe(bigText)
    expect(read.hash).toBe(note.hash)
  })

  it('saves with the base hash and returns the new summary', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'V1' })

    const result = await session.saveNote(note.id, 'V2', note.hash)

    expect(result).toMatchObject({ ok: true, note: { preview: 'V2' } })
    expect(result.ok && result.note).not.toHaveProperty('text')
  })

  it('passes a conflict through, writing nothing', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'V1' })
    repo.files.set(note.fileName, 'Do outro PC')

    const result = await session.saveNote(note.id, 'Meu', note.hash)

    expect(result).toMatchObject({ ok: false, reason: 'conflict', disk: { text: 'Do outro PC' } })
    expect(repo.files.get(note.fileName)).toBe('Do outro PC')
  })

  it('copies the whole file to the clipboard and reports the word count', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: bigText })

    await expect(session.copyNote(note.id)).resolves.toEqual({ words: 6003 })
    expect(clipboard).toEqual([bigText])
  })

  it('copies only the content by default (the title is not part of the file)', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Título',
      text: 'corpo do prompt'
    })

    await session.copyNote(note.id)

    expect(clipboard).toEqual(['corpo do prompt'])
  })

  it('copies with the title when asked', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Título',
      text: 'corpo do prompt'
    })

    await session.copyNote(note.id, { withTitle: true })

    expect(clipboard).toEqual(['Título\n\ncorpo do prompt'])
  })

  it('renames a note (title in the metadata) and returns the summary', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Velho',
      text: 'corpo'
    })

    await expect(session.setNoteTitle(note.id, 'Novo')).resolves.toMatchObject({ title: 'Novo' })
    expect(repo.files.get(`${note.id}-novo.txt`)).toBe('corpo')
  })

  it('lists the {{variables}} of a prompt template, from the disk or from the editor', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      text: 'Revise {{arquivo}} em {{linguagem}}. {{arquivo}}!'
    })

    await expect(session.getTemplateVars(note.id)).resolves.toEqual(['arquivo', 'linguagem'])
    await expect(session.getTemplateVars(note.id, 'só {{tom}}')).resolves.toEqual(['tom'])
  })

  it('copies a template filled in, without touching the .txt; words counted on what was copied', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Revisão',
      text: 'Revise {{arquivo}} em {{linguagem}}.'
    })

    const result = await session.copyNote(note.id, {
      withTitle: true,
      vars: { arquivo: 'board.ts', linguagem: 'TypeScript estrito' }
    })

    expect(clipboard).toEqual(['Revisão\n\nRevise board.ts em TypeScript estrito.'])
    expect(result).toEqual({ words: 6 })
    expect(repo.files.get(note.fileName)).toBe('Revise {{arquivo}} em {{linguagem}}.')
  })

  it('a filled-in copy uses the unsaved editor text when given', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: '{{a}}' })

    await session.copyNote(note.id, { text: 'editado {{b}}', vars: { b: 'B' } })

    expect(clipboard).toEqual(['editado B'])
  })

  it('copies the text given by the editor (unsaved edits) instead of the disk', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'No disco' })

    await session.copyNote(note.id, { text: 'Ainda não salvo' })

    expect(clipboard).toEqual(['Ainda não salvo'])
  })

  it('sets color and icon and returns the summary', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 } })

    await expect(
      session.setNoteStyle(note.id, { color: 'roxo', icon: 'template' })
    ).resolves.toMatchObject({
      color: 'roxo',
      icon: 'template'
    })
  })

  it('sets and removes highlight dates and returns the summaries', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 } })

    await expect(
      session.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])
    ).resolves.toMatchObject([{ id: note.id, highlightDate: '2026-11-10' }])
    await expect(session.setNoteHighlights([{ id: note.id, date: null }])).resolves.toMatchObject([
      { id: note.id, highlightDate: null }
    ])
  })

  it('tells the window which day it is, by the clock of the main process', async () => {
    const local = new Date(2026, 10, 4, 23, 30)

    await expect(createSession({ ...deps(), now: () => local }).getToday()).resolves.toBe(
      '2026-11-04'
    )
  })

  it('notifies external changes with summaries', async () => {
    const d = deps()
    const session = createSession(d)
    await session.openFolder('/notas')
    repo.files.set('externa.txt', bigText)

    ;(d.watcher as FakeWatcher).trigger()

    await vi.waitFor(() => expect(notified).toHaveLength(1))
    // ~60 KB de texto viram um resumo de poucas centenas de bytes.
    expect(JSON.stringify(notified[0]).length).toBeLessThan(1500)
  })
})

describe('createSession (real folder)', () => {
  const tempDir = useTempDir()

  async function realSession() {
    const root = await tempDir()
    const notesDir = join(root, 'notas')
    await mkdir(notesDir)
    const deps: SessionDeps = {
      config: new JsonLocalConfigStore(join(root, 'config', 'config.json')),
      folderExists,
      pickFolder: async () => notesDir,
      openBoard: (folder) =>
        createBoard({
          notes: new FsNoteRepository(folder),
          meta: fsMetadata(folder),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher: { watch: () => () => {} },
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {}
    }
    return { root, notesDir, deps }
  }

  it('keeps the config outside the notes folder', async () => {
    const { root, notesDir, deps } = await realSession()

    await createSession(deps).openFolder(notesDir)

    expect(await readdir(notesDir)).not.toContain('config.json')
    expect(JSON.parse(await readFile(join(root, 'config', 'config.json'), 'utf8'))).toMatchObject({
      lastFolder: notesDir
    })
  })

  it('reads a CRLF note written by another system and saves it back with LF', async () => {
    const { notesDir, deps } = await realSession()
    await writeFile(join(notesDir, 'windows.txt'), 'Do Windows\r\nlinha\r\n')
    const session = createSession(deps)

    const result = await session.openFolder(notesDir)
    if (!result.ok) throw new Error('não abriu')
    const [note] = result.snapshot.notes
    // .txt criado por fora: título vem do nome do arquivo; o conteúdo fica intacto.
    expect(note).toMatchObject({ title: 'windows', preview: 'Do Windows\nlinha\n' })
    const { text, hash } = await session.readNote(note!.id)
    expect(text).toBe('Do Windows\nlinha\n')

    await session.saveNote(note!.id, text + 'nova\r\n', hash)

    expect(await readFile(join(notesDir, 'windows.txt'), 'utf8')).toBe('Do Windows\nlinha\nnova\n')
  })

  it('creates the .txt and its metadata on disk, and finds them after a restart', async () => {
    const { notesDir, deps } = await realSession()
    const first = createSession(deps)
    await first.openFolder(notesDir)
    const block = await first.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await first.createNote({
      categoryIds: [block.id],
      title: 'Trocar lâmpada',
      text: 'da cozinha'
    })

    const files = await readdir(notesDir)
    expect(files).toContain(`${note.id}-trocar-lampada.txt`)
    expect(await readdir(join(notesDir, '.noteplot', 'notes'))).toEqual([`${note.id}.json`])

    const second = createSession(deps)
    const startup = await second.getStartup()
    expect(startup).toEqual({ kind: 'open', folder: notesDir })
    const reopened = await second.openFolder(notesDir)
    expect(reopened.ok && reopened.snapshot.notes[0]).toMatchObject({
      id: note.id,
      categoryIds: [block.id],
      title: 'Trocar lâmpada'
    })
  })

  it('never deletes anything when the last folder is missing', async () => {
    const { root, notesDir, deps } = await realSession()
    await writeFile(join(notesDir, 'a.txt'), 'A')
    await createSession(deps).openFolder(notesDir)

    const session = createSession({ ...deps, folderExists: async () => false })
    await session.getStartup()
    await session.openFolder(notesDir)

    expect(await readdir(notesDir)).toContain('a.txt')
    expect(JSON.parse(await readFile(join(root, 'config', 'config.json'), 'utf8')).lastFolder).toBe(
      notesDir
    )
  })
  it('trash screen on disk: lists, restores days later and empties the trash folder', async () => {
    const { notesDir, deps } = await realSession()
    const session = createSession(deps)
    await session.openFolder(notesDir)
    const a = await session.createNote({ position: { x: 0, y: 0 }, title: 'Volta', text: 'a' })
    const b = await session.createNote({ position: { x: 900, y: 0 }, title: 'Vai', text: 'b' })
    await session.deleteNote(a.id)
    await session.deleteNote(b.id)

    // Outra sessão (o app reaberto) ainda vê os dois itens.
    const reopened = createSession(deps)
    await reopened.openFolder(notesDir)
    const items = await reopened.listTrash()
    expect(items.map((i) => i.title).sort()).toEqual(['Vai', 'Volta'])

    const volta = items.find((i) => i.title === 'Volta')!
    const snapshot = await reopened.restoreFromTrash(volta.id)
    expect(snapshot.notes.map((n) => n.title)).toEqual(['Volta'])
    expect((await reopened.search('volta')).total).toBe(1)

    expect(await reopened.emptyTrash()).toEqual({ removed: 1 })
    expect(await reopened.listTrash()).toEqual([])
    expect(await readdir(join(notesDir, '.noteplot', 'trash'))).toEqual([])
    expect(await readdir(notesDir)).toContain(`${a.id}-volta.txt`)
  })
})

describe('createSession (study, Fase 7)', () => {
  let study: ReturnType<typeof memoryStudy>
  let notified: BoardSummary[]
  let watcher: FakeWatcher
  let clock: number

  function deps(): SessionDeps {
    notified = []
    watcher = new FakeWatcher()
    let n = 0
    return {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date(clock)
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher,
      notify: (s) => notified.push(s),
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(clock),
      writeClipboard: () => {},
      createStudy: () =>
        createStudy({
          repo: study,
          scheduler: () => new FakeScheduler(),
          newId: () => `R${++n}`,
          now: () => new Date(clock),
          installId: 'pc1'
        })
    }
  }

  beforeEach(() => {
    study = memoryStudy()
    clock = new Date(2026, 10, 3, 10).getTime()
  })

  async function withCard() {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Mitose',
      text: 'fases',
      space: 'study'
    })
    return { session, note }
  }

  describe('review of a selection', () => {
    it('only the selected cards that are due; new ones and Notas notes stay out', async () => {
      const session = createSession(deps())
      await session.openFolder('/notas')
      const make = (title: string, space: 'study' | 'notes' = 'study') =>
        session.createNote({ position: { x: 0, y: 0 }, title, text: title, space })
      const a = await make('A')
      const b = await make('B')
      const fresh = await make('Nova')
      const plain = await make('Lembrete', 'notes')
      await session.reviewCard(a.id, 3, 1000)
      await session.reviewCard(b.id, 4, 1000)
      const ids = [a.id, b.id, fresh.id, plain.id]

      await expect(session.getStudySelection(ids)).resolves.toEqual([])

      clock += 2 * 86_400_000 // FakeScheduler: Bom = 1 d, Fácil = 4 d
      await expect(session.getStudySelection(ids)).resolves.toEqual([
        { noteId: a.id, status: 'overdue' }
      ])
    })

    it('without a folder or a list, nothing to review', async () => {
      await expect(createSession(deps()).getStudySelection(['X'])).resolves.toEqual([])
      const session = createSession(deps())
      await session.openFolder('/notas')
      await expect(session.getStudySelection('x' as never)).rejects.toThrow(/lista/)
    })
  })

  describe('memory map, with the real FSRS', () => {
    const DAY = 86_400_000
    let reviews = 0
    const realStudy = () => ({
      ...deps(),
      createStudy: () =>
        createStudy({
          repo: study,
          scheduler: (settings) => new FsrsScheduler(settings.retention),
          newId: () => `F${String(++reviews).padStart(4, '0')}`,
          now: () => new Date(clock),
          installId: 'pc1'
        })
    })

    async function cards() {
      const session = createSession(realStudy())
      await session.openFolder('/notas')
      const note = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Mitose',
        text: 'fases',
        space: 'study'
      })
      return { session, note }
    }

    describe('estado:aprendendo (bug: never matched with the real FSRS)', () => {
      const found = async (session: Awaited<ReturnType<typeof cards>>['session'], q: string) =>
        (await session.search(q, 'study')).results.map((r) => r.noteId)

      it('a card whose first answer was "Errei" is learning', async () => {
        const { session, note } = await cards()
        await session.reviewCard(note.id, 1, 1000)
        await expect(found(session, 'estado:aprendendo')).resolves.toEqual([note.id])
        await expect(found(session, 'estado:revisao')).resolves.toEqual([])
      })

      it('a card forgotten after being learned is learning again', async () => {
        const { session, note } = await cards()
        await session.reviewCard(note.id, 3, 1000)
        clock += 3 * DAY
        await session.reviewCard(note.id, 1, 1000)
        await expect(found(session, 'estado:aprendendo')).resolves.toEqual([note.id])
      })

      it('the next good answer turns it into a review card', async () => {
        const { session, note } = await cards()
        await session.reviewCard(note.id, 1, 1000)
        clock += DAY
        await session.reviewCard(note.id, 3, 1000)
        await expect(found(session, 'estado:aprendendo')).resolves.toEqual([])
        await expect(found(session, 'estado:revisao')).resolves.toEqual([note.id])
      })

      it('a new card is neither', async () => {
        const { session, note } = await cards()
        await expect(found(session, 'estado:novo')).resolves.toEqual([note.id])
        await expect(found(session, 'estado:aprendendo')).resolves.toEqual([])
      })
    })

    describe('badges while the app stays open (bug: stuck until the folder changed)', () => {
      it('getStudyBadges recomputes them for the current time, with no change in the folder', async () => {
        const { session, note } = await cards()
        const reviewed = await session.reviewCard(note.id, 3, 1000) // Bom = 3 d
        expect(reviewed.study).toMatchObject({ status: 'scheduled', nextIn: '3 d' })

        clock += DAY
        expect((await session.getStudyBadges())[note.id]).toMatchObject({ nextIn: '2 d' })

        clock += 5 * DAY
        expect((await session.getStudyBadges())[note.id]).toMatchObject({
          status: 'overdue',
          overdueDays: 3,
          nextIn: null
        })
      })

      it('only notes of the Estudos space; without a folder, nothing', async () => {
        await expect(createSession(realStudy()).getStudyBadges()).resolves.toEqual({})
        const { session, note } = await cards()
        const plain = await session.createNote({ position: { x: 0, y: 300 }, title: 'Lembrete' })
        const badges = await session.getStudyBadges()
        expect(Object.keys(badges)).toEqual([note.id])
        expect(badges[plain.id]).toBeUndefined()
      })
    })

    it('without a folder the map is empty', async () => {
      await expect(createSession(realStudy()).getMemoryMap()).resolves.toEqual({})
    })

    it('a new card and a Notas note stay out; a card just reviewed has full ink', async () => {
      const { session, note } = await cards()
      await session.createNote({ position: { x: 0, y: 300 }, title: 'Lembrete' })
      await expect(session.getMemoryMap()).resolves.toEqual({})

      await session.reviewCard(note.id, 3, 1000)
      await expect(session.getMemoryMap()).resolves.toEqual({})
    })

    it('fades through the bands as days pass after a "Bom"', async () => {
      const { session, note } = await cards()
      await session.reviewCard(note.id, 3, 1000)
      const levelAfter = async (days: number) => {
        clock += days * DAY
        const level = (await session.getMemoryMap())[note.id]
        clock -= days * DAY
        return level
      }

      await expect(levelAfter(0.5)).resolves.toBeUndefined() // r ≥ 0,95
      await expect(levelAfter(2)).resolves.toBe(3)
      await expect(levelAfter(4)).resolves.toBe(2)
      await expect(levelAfter(8)).resolves.toBe(1)
      await expect(levelAfter(20)).resolves.toBe(0)
    })

    it('a wrong answer looks weak right away, though r is back at 1', async () => {
      const { session, note } = await cards()
      await session.reviewCard(note.id, 1, 1000)
      await expect(session.getMemoryMap()).resolves.toEqual({ [note.id]: 1 })
    })

    it('the next good answer restores the ink', async () => {
      const { session, note } = await cards()
      await session.reviewCard(note.id, 1, 1000)
      clock += DAY
      await session.reviewCard(note.id, 3, 1000)
      await expect(session.getMemoryMap()).resolves.toEqual({})
    })

    it('changing the retention moves the bands at once', async () => {
      const { session, note } = await cards()
      await session.reviewCard(note.id, 3, 1000)
      clock += 2 * DAY
      const before = (await session.getMemoryMap())[note.id]
      await session.setStudySettings({ retention: 0.97 })
      expect((await session.getMemoryMap())[note.id]).toBeLessThan(before!)
    })
  })

  it('study notes carry their card badge; Notas notes do not', async () => {
    const { session, note } = await withCard()
    const plain = await session.createNote({ position: { x: 0, y: 0 }, title: 'Lembrete' })

    expect(note.study).toMatchObject({ status: 'new' })
    expect(plain.study).toBeNull()
  })

  it('moving a note to Estudos makes it a new card in the queue', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, title: 'Mitose' })

    const moved = await session.setNoteSpace(note.id, 'study')

    expect(moved).toMatchObject({ space: 'study', study: { status: 'new' } })
    await expect(session.getStudyQueue()).resolves.toEqual([{ noteId: note.id, status: 'new' }])
  })

  it('reviewing takes the card off the queue; the buttons show the next intervals; undo puts it back', async () => {
    const { session, note } = await withCard()

    await expect(session.getStudyCard(note.id)).resolves.toMatchObject({
      preview: [
        { rating: 1, label: '10 min' },
        { rating: 2, label: '1 d' },
        { rating: 3, label: '1 d' },
        { rating: 4, label: '4 d' }
      ]
    })
    await session.reviewCard(note.id, 3, 2000)
    await expect(session.getStudyQueue()).resolves.toEqual([])

    await expect(session.undoReview()).resolves.toBe(note.id)
    await expect(session.getStudyQueue()).resolves.toHaveLength(1)
  })

  it('pause and bury return the updated badge', async () => {
    const { session, note } = await withCard()
    await expect(session.suspendCard(note.id, true)).resolves.toMatchObject({
      study: { status: 'suspended' }
    })
    await expect(session.suspendCard(note.id, false)).resolves.toMatchObject({
      study: { status: 'new' }
    })
    await expect(session.buryCard(note.id)).resolves.toMatchObject({ study: { status: 'buried' } })
  })

  it('stats and the queue of one block', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const bio = await session.createBlock({ name: 'Bio', position: { x: 0, y: 0 }, space: 'study' })
    const a = await session.createNote({ categoryIds: [bio.id], title: 'Mitose' })
    await session.createNote({ position: { x: 900, y: 0 }, title: 'Avulsa', space: 'study' })

    await expect(session.getStudyStats()).resolves.toMatchObject({ new: 2, total: 2 })
    await expect(session.getStudyQueue([bio.id])).resolves.toEqual([
      { noteId: a.id, status: 'new' }
    ])
  })

  it('the queue of several sections, and how much each section has now', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const bio = await session.createBlock({ name: 'Bio', position: { x: 0, y: 0 }, space: 'study' })
    const his = await session.createBlock({
      name: 'História',
      position: { x: 3000, y: 0 },
      space: 'study'
    })
    const a = await session.createNote({ categoryIds: [bio.id], title: 'Mitose' })
    const b = await session.createNote({ categoryIds: [his.id], title: 'Revolução' })
    const solta = await session.createNote({
      position: { x: 900, y: 0 },
      title: 'Avulsa',
      space: 'study'
    })

    const ids = async (blockIds?: string[]) =>
      (await session.getStudyQueue(blockIds)).map((q) => q.noteId).sort()
    expect(await ids([bio.id, his.id])).toEqual([a.id, b.id].sort())
    expect(await ids([NO_BLOCK])).toEqual([solta.id])
    expect(await ids([])).toEqual([])
    expect(await ids()).toHaveLength(3)
    await expect(session.getStudySections()).resolves.toEqual({
      [bio.id]: 1,
      [his.id]: 1,
      [NO_BLOCK]: 1
    })
  })

  it('refuses sections that are not a list of ids (input from the window)', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    await expect(session.getStudyQueue('BIO' as unknown as string[])).rejects.toThrow(/lista/)
    await expect(session.getStudyQueue([1] as unknown as string[])).rejects.toThrow(/lista/)
  })

  it('without a folder, no sections', async () => {
    const session = createSession(deps())
    await expect(session.getStudySections()).resolves.toEqual({})
  })

  it('after 15 days away, everything that piled up is pending and days away is reported', async () => {
    const { session, note } = await withCard()
    await session.reviewCard(note.id, 3, 1000)
    clock += 15 * 86_400_000

    await expect(session.getStudyStats()).resolves.toMatchObject({ overdue: 1, daysAway: 15 })
  })

  it('search stays in the space of the open tab unless espaço:todos', async () => {
    const { session } = await withCard()
    await session.createNote({ position: { x: 0, y: 0 }, title: 'Mitose no caderno' })

    expect((await session.search('mitose', 'study')).total).toBe(1)
    expect((await session.search('mitose', 'notes')).total).toBe(1)
    expect((await session.search('mitose espaço:todos', 'notes')).total).toBe(2)
    expect((await session.search('estado:novo', 'study')).total).toBe(1)
  })

  it('a review made on the other machine triggers a window update', async () => {
    const { note } = await withCard()
    await study.reviews.add({
      id: 'OUTRA',
      noteId: note.id,
      at: new Date(clock).toISOString(),
      rating: 4,
      durationMs: 1,
      contentHash: note.hash,
      installId: 'pc2'
    })

    watcher.trigger({ kind: 'meta', fileName: 'OUTRA.json' })

    await vi.waitFor(() => expect(notified).toHaveLength(1))
    expect(notified[0]!.notes[0]!.study).toMatchObject({ status: 'scheduled' })
  })

  it('settings can be read and changed', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')

    await expect(session.getStudySettings()).resolves.toMatchObject({
      retention: 0.9,
      dayStartHour: 4
    })
    await expect(session.setStudySettings({ retention: 0.85 })).resolves.toMatchObject({
      settings: { retention: 0.85 }
    })
  })

  it('changing the settings returns the board again, with badges under the new rules', async () => {
    const { session, note } = await withCard()

    const { settings, board } = await session.setStudySettings({ dayStartHour: 6, newPerDay: 5 })

    expect(settings).toMatchObject({ dayStartHour: 6, newPerDay: 5, reviewsPerDay: null })
    expect(board.notes.find((n) => n.id === note.id)?.study).toMatchObject({ status: 'new' })
    await expect(session.getStudySettings()).resolves.toMatchObject({ dayStartHour: 6 })
  })

  it('invalid settings are refused and nothing changes', async () => {
    const { session } = await withCard()

    await expect(session.setStudySettings({ retention: 0.5 })).rejects.toThrow(/retenção/i)
    await expect(session.setStudySettings({ dayStartHour: 24 })).rejects.toThrow(/virada/i)
    await expect(session.setStudySettings({ newPerDay: -1 })).rejects.toThrow(/limite/i)
    await expect(session.getStudySettings()).resolves.toMatchObject({
      retention: 0.9,
      dayStartHour: 4,
      newPerDay: null
    })
  })
})

describe('createSession (deleting)', () => {
  function deps(): SessionDeps {
    return {
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher: new FakeWatcher(),
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {}
    }
  }

  it('a deleted note disappears from the search and comes back on restore', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const note = await session.createNote({ position: { x: 0, y: 0 }, title: 'Prompt de revisão' })

    const { trashId } = await session.deleteNote(note.id)
    expect((await session.search('revisao')).total).toBe(0)

    const snapshot = await session.restoreFromTrash(trashId)
    expect(snapshot.notes.map((n) => n.id)).toEqual([note.id])
    expect((await session.search('revisao')).total).toBe(1)
  })

  it('deleting a category returns its notes, now uncategorized', async () => {
    const session = createSession(deps())
    await session.openFolder('/notas')
    const block = await session.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await session.createNote({ categoryIds: [block.id] })

    const result = await session.deleteBlock(block.id)

    expect(result.notes).toEqual([expect.objectContaining({ id: note.id, categoryIds: [] })])
    const restored = await session.restoreFromTrash(result.trashId)
    expect(restored.notes[0]?.categoryIds).toEqual([block.id])
  })
})

describe('createSession (updates)', () => {
  const base = (): SessionDeps => ({
    config: new MemoryConfig(),
    folderExists: async () => false,
    pickFolder: async () => null,
    openBoard: () => {
      throw new Error('não usado')
    },
    appInfo: () => ({ name: 'note-plot', version: '0.1.0', platform: 'win32' }),
    watcher: new FakeWatcher(),
    notify: () => {},
    createSearch: () => createSearch(new NaiveTextIndex()),
    now: () => new Date(),
    writeClipboard: () => {}
  })

  it('without an update service (dev, Linux): disabled, and install does nothing', async () => {
    const session = createSession(base())
    await expect(session.getUpdateStatus()).resolves.toEqual({ state: 'disabled' })
    await expect(session.installUpdate()).resolves.toBeUndefined()
  })

  it('reports the current update status', async () => {
    const updater = new FakeUpdater()
    const updates = createUpdates({ updater, onStatus: () => {} })
    const session = createSession({ ...base(), updates })

    await expect(session.getUpdateStatus()).resolves.toEqual({ state: 'idle' })
    updater.emit({ kind: 'available', version: '0.2.0' })
    await expect(session.getUpdateStatus()).resolves.toEqual({
      state: 'available',
      version: '0.2.0'
    })
  })

  it('installs only a downloaded update', async () => {
    const updater = new FakeUpdater()
    const updates = createUpdates({ updater, onStatus: () => {} })
    const session = createSession({ ...base(), updates })

    await session.installUpdate()
    expect(updater.installs).toBe(0)

    updater.emit({ kind: 'downloaded', version: '0.2.0' })
    await session.installUpdate()
    expect(updater.installs).toBe(1)
  })
})

describe('createSession (tags, duplicate, checklists, history, arrange modes)', () => {
  const tempDir = useTempDir()
  let clock: number

  beforeEach(() => {
    clock = new Date(2026, 10, 3, 10).getTime()
  })

  /** Pasta de verdade: o que vai para o disco é o que outra máquina (ou outro editor) vai ler. */
  async function realSession() {
    const root = await tempDir()
    const notesDir = join(root, 'notas')
    await mkdir(notesDir)
    const clipboard: string[] = []
    const study = memoryStudy()
    let n = 0
    const session = createSession({
      config: new JsonLocalConfigStore(join(root, 'config', 'config.json')),
      folderExists,
      pickFolder: async () => notesDir,
      openBoard: (folder) =>
        createBoard({
          notes: new FsNoteRepository(folder),
          meta: fsMetadata(folder),
          newId: createUlid(),
          now: () => new Date(clock)
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher: { watch: () => () => {} },
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(clock),
      writeClipboard: (text) => clipboard.push(text),
      createStudy: () =>
        createStudy({
          repo: study,
          scheduler: () => new FakeScheduler(),
          newId: () => `R${++n}`,
          now: () => new Date(clock),
          installId: 'pc1'
        })
    })
    await session.openFolder(notesDir)
    const metaOf = async (id: string) =>
      JSON.parse(await readFile(join(notesDir, '.noteplot', 'notes', `${id}.json`), 'utf8'))
    const historyOf = (id: string) =>
      readdir(join(notesDir, '.noteplot', 'history', id)).catch(() => [] as string[])
    return { session, notesDir, clipboard, study, metaOf, historyOf }
  }

  describe('tags', () => {
    it('are written to the metadata file, never to the .txt, and the search finds them', async () => {
      const { session, notesDir, metaOf } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, title: 'A', text: 'corpo' })

      const tagged = await session.setNoteTags(note.id, ['#Urgente', 'casa', 'urgente'])

      expect(tagged.tags).toEqual(['Urgente', 'casa'])
      expect((await metaOf(note.id)).tags).toEqual(['Urgente', 'casa'])
      expect(await readFile(join(notesDir, note.fileName), 'utf8')).toBe('corpo')
      const found = await session.search('tag:urgente')
      expect(found.matches.map((m) => m.noteId)).toEqual([note.id])
      expect((await session.search('tag:outra')).total).toBe(0)
    })

    it('removing every tag takes the note out of the tag search', async () => {
      const { session } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, title: 'A' })
      await session.setNoteTags(note.id, ['x'])

      await session.setNoteTags(note.id, [])

      expect((await session.search('tag:x')).total).toBe(0)
    })

    it('reopening the folder brings the tags back', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, title: 'A' })
      await session.setNoteTags(note.id, ['ideia'])

      const reopened = await session.openFolder(notesDir)

      expect(reopened.ok && reopened.snapshot.notes[0]?.tags).toEqual(['ideia'])
    })
  })

  describe('duplicate', () => {
    it('writes a second .txt with the same content and its own metadata', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Prompt',
        text: 'Olá {{nome}}'
      })

      const copy = await session.duplicateNote(note.id)

      expect(copy.title).toBe('Prompt (cópia)')
      expect(copy.preview).toBe('Olá {{nome}}')
      expect(await readFile(join(notesDir, copy.fileName), 'utf8')).toBe('Olá {{nome}}')
      const txts = (await readdir(notesDir)).filter((f) => f.endsWith('.txt'))
      expect(txts.sort()).toEqual([note.fileName, copy.fileName].sort())
    })

    it('the copy of a study card is a new card with no reviews', async () => {
      const { session } = await realSession()
      const card = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Mitose',
        text: 'fases',
        space: 'study'
      })
      await session.reviewCard(card.id, 3, 1000)

      const copy = await session.duplicateNote(card.id)

      expect(copy.space).toBe('study')
      expect(copy.study).toMatchObject({ status: 'new' })
      expect((await session.getStudyQueue()).map((q) => q.noteId)).toContain(copy.id)
    })

    it('the copy is searchable right away', async () => {
      const { session } = await realSession()
      const note = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Receita',
        text: 'farinha'
      })

      const copy = await session.duplicateNote(note.id)

      const found = (await session.search('farinha')).matches.map((m) => m.noteId)
      expect(found.sort()).toEqual([note.id, copy.id].sort())
    })
  })

  describe('checklists', () => {
    it('ticking a task changes one character of the .txt and updates the progress', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Compras',
        text: '- [ ] leite\n- [ ] pão'
      })
      expect(note.checks).toEqual({ done: 0, total: 2 })

      const result = await session.toggleNoteCheck(note.id, 1, note.hash)

      expect(result).toMatchObject({ ok: true, note: { checks: { done: 1, total: 2 } } })
      expect(await readFile(join(notesDir, note.fileName), 'utf8')).toBe('- [ ] leite\n- [x] pão')
    })

    it('a file edited outside since the card was drawn is a conflict, and stays as it is', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })
      await writeFile(join(notesDir, note.fileName), '[ ] b\n[ ] a')

      const result = await session.toggleNoteCheck(note.id, 0, note.hash)

      expect(result.ok).toBe(false)
      expect(await readFile(join(notesDir, note.fileName), 'utf8')).toBe('[ ] b\n[ ] a')
    })

    it('tarefas:abertas follows the ticks', async () => {
      const { session } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })
      expect((await session.search('tarefas:abertas')).total).toBe(1)

      await session.toggleNoteCheck(note.id, 0, note.hash)

      expect((await session.search('tarefas:abertas')).total).toBe(0)
      expect((await session.search('tarefas:feitas')).total).toBe(1)
    })

    it('a CRLF file from Windows is ticked and saved with LF', async () => {
      const { session, notesDir } = await realSession()
      await writeFile(join(notesDir, 'lista.txt'), '[ ] a\r\n[ ] b\r\n')
      const reopened = await session.openFolder(notesDir)
      const note = reopened.ok ? reopened.snapshot.notes[0]! : null

      await session.toggleNoteCheck(note!.id, 0, note!.hash)

      expect(await readFile(join(notesDir, 'lista.txt'), 'utf8')).toBe('[x] a\n[ ] b\n')
    })
  })

  describe('version history', () => {
    it('saving keeps the old text as a plain .txt inside .noteplot/history', async () => {
      const { session, notesDir, historyOf } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'versão 1' })

      await session.saveNote(note.id, 'versão 2', note.hash)

      const [file] = await historyOf(note.id)
      expect(file).toMatch(/^\d{4}-\d{2}-\d{2}T[\d-]+Z_[0-9a-f]+\.txt$/)
      expect(await readFile(join(notesDir, '.noteplot', 'history', note.id, file!), 'utf8')).toBe(
        'versão 1'
      )
      // O histórico não vira nota: a pasta continua com um .txt só.
      expect((await readdir(notesDir)).filter((f) => f.endsWith('.txt'))).toEqual([note.fileName])
    })

    it('lists, reads and restores; restoring reaches the disk and the search', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'abacaxi' })
      const saved = await session.saveNote(note.id, 'banana', note.hash)
      clock += 1000

      const versions = await session.listNoteVersions(note.id)
      expect(versions).toHaveLength(1)
      expect(await session.readNoteVersion(note.id, versions[0]!.id)).toBe('abacaxi')

      const restored = await session.restoreNoteVersion(note.id, versions[0]!.id)

      expect(restored.hash).toBe(note.hash)
      expect(saved.ok && saved.note.hash).not.toBe(note.hash)
      expect(await readFile(join(notesDir, note.fileName), 'utf8')).toBe('abacaxi')
      expect((await session.search('abacaxi')).total).toBe(1)
      expect((await session.search('banana')).total).toBe(0)
      expect(await session.listNoteVersions(note.id)).toHaveLength(2)
    })

    it('a study card restored to an older text is flagged as changed since the last review', async () => {
      const { session } = await realSession()
      const card = await session.createNote({
        position: { x: 0, y: 0 },
        title: 'Mitose',
        text: 'fases v1',
        space: 'study'
      })
      const saved = await session.saveNote(card.id, 'fases v2', card.hash)
      await session.reviewCard(card.id, 3, 1000)
      expect(saved.ok).toBe(true)
      clock += 1000

      const [version] = await session.listNoteVersions(card.id)
      const restored = await session.restoreNoteVersion(card.id, version!.id)

      expect(restored.study?.changed).toBe(true)
    })

    it('emptying the trash removes the history folder of the deleted note', async () => {
      const { session, notesDir, historyOf } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'v1' })
      await session.saveNote(note.id, 'v2', note.hash)
      await session.deleteNote(note.id)
      expect(await historyOf(note.id)).toHaveLength(1)

      await session.emptyTrash()

      expect(await readdir(join(notesDir, '.noteplot', 'history'))).toEqual([])
    })

    it('refuses a forged version id instead of reading outside the history folder', async () => {
      const { session, notesDir } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'v1' })
      await writeFile(join(notesDir, 'segredo.txt'), 'não é versão')

      await expect(session.readNoteVersion(note.id, '../../../segredo')).rejects.toThrow(/inválida/)
      await expect(session.restoreNoteVersion(note.id, '../../../segredo')).rejects.toThrow(
        /inválida/
      )
      expect(await readFile(join(notesDir, note.fileName), 'utf8')).toBe('v1')
    })

    it('many saves in a row (autosave) queue up without losing the first text', async () => {
      const { session, historyOf } = await realSession()
      const note = await session.createNote({ position: { x: 0, y: 0 }, text: 'original' })

      await Promise.all(
        ['a', 'ab', 'abc', 'abcd'].map((text) => session.saveNote(note.id, text, null))
      )

      expect(await historyOf(note.id)).toHaveLength(1)
      expect((await session.readNote(note.id)).text).toBe('abcd')
    })
  })

  describe('arrange modes', () => {
    it('each mode moves the notes to different places, and the positions reach the disk', async () => {
      const { session, metaOf } = await realSession()
      const block = await session.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
      const notes = []
      for (const title of ['C', 'A', 'B']) {
        notes.push(await session.createNote({ categoryIds: [block.id], title }))
      }

      const column = await session.arrangeBlock(block.id, 'column')
      expect(new Set(column.notes.map((n) => n.position.x))).toEqual(new Set([0]))
      expect(column.previous).toHaveLength(column.notes.length)

      const byTitle = await session.arrangeAll('notes', 'title')
      const first = byTitle.notes.find((n) => n.title === 'A')!
      expect(first.position).toEqual({ x: 0, y: 100 })
      expect((await metaOf(first.id)).position).toEqual({ x: 0, y: 100 })
    })

    it('without a mode it is the grid, and an unknown mode is refused', async () => {
      const { session } = await realSession()
      const block = await session.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
      await session.createNote({ categoryIds: [block.id], title: 'A' })
      await session.arrangeBlock(block.id, 'column')

      expect((await session.arrangeBlock(block.id)).notes).toEqual([])
      await expect(session.arrangeBlock(block.id, 'espiral' as never)).rejects.toThrow(
        /desconhecido/
      )
    })
  })
})

describe('AI mode: tags, duplicate and arrange modes', () => {
  async function aiSession() {
    const channel = new MemoryAiChannel()
    const watcher = new FakeWatcher()
    const repo = new MemoryNoteRepository()
    const meta = memoryMetadata()
    const session = createSession({
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({ notes: repo, meta, newId: createUlid(), now: () => new Date() }),
      appInfo: () => ({ name: 'note-plot', version: '9.9.9', platform: 'linux' }),
      watcher,
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      createAiChannel: () => channel
    })
    await session.openFolder('/notas')
    async function send(id: string, ops: unknown[]) {
      channel.putCommands(JSON.stringify({ id, ops }), Date.now())
      watcher.trigger({ kind: 'ai' })
      await vi.waitFor(() => expect(channel.result()?.['id']).toBe(id))
      return channel.result()!
    }
    await send('0', [{ op: 'begin', agent: 'Claude', task: 'Teste' }])
    return { session, channel, send, repo, meta }
  }

  const notesOf = (channel: MemoryAiChannel) =>
    channel.board()!['notes'] as { id: string; title: string; tags: string[] }[]

  it('creates a note with tags, then replaces them', async () => {
    const { channel, send } = await aiSession()

    const created = await send('1', [
      { op: 'createNote', ref: 'n', title: 'Bolo', text: 'x', tags: ['#Doce', 'receita'] }
    ])
    expect(created).toMatchObject({ ok: true })
    expect(notesOf(channel)[0]?.tags).toEqual(['Doce', 'receita'])

    const changed = await send('2', [{ op: 'setTags', id: 'n', tags: ['festa', 'FESTA'] }])
    expect(changed).toMatchObject({ ok: true, results: [{ op: 'setTags', tags: ['festa'] }] })
    expect(notesOf(channel)[0]?.tags).toEqual(['festa'])
  })

  it('refuses tags that are not a list of strings, leaving the note as it was', async () => {
    const { channel, send } = await aiSession()
    await send('1', [{ op: 'createNote', ref: 'n', title: 'Bolo', tags: ['doce'] }])

    const bad = await send('2', [{ op: 'setTags', id: 'n', tags: 'festa' }])

    expect(bad).toMatchObject({ ok: false })
    expect(String(bad['error'])).toMatch(/tags/)
    expect(notesOf(channel)[0]?.tags).toEqual(['doce'])
  })

  it('duplicates a note and can use the copy by its ref in the same batch', async () => {
    const { channel, send, repo } = await aiSession()

    const result = await send('1', [
      { op: 'createNote', ref: 'a', title: 'Modelo', text: 'corpo' },
      { op: 'duplicateNote', id: 'a', ref: 'b' },
      { op: 'setTitle', id: 'b', title: 'Modelo 2' }
    ])

    expect(result).toMatchObject({ ok: true })
    expect(
      notesOf(channel)
        .map((n) => n.title)
        .sort()
    ).toEqual(['Modelo', 'Modelo 2'])
    expect([...repo.files.values()]).toEqual(['corpo', 'corpo'])
  })

  it('arranges in a chosen mode and refuses an unknown one', async () => {
    const { send } = await aiSession()
    await send('1', [
      { op: 'createBlock', ref: 'b', name: 'Casa' },
      { op: 'createNote', title: 'B', blocks: ['b'] },
      { op: 'createNote', title: 'A', blocks: ['b'] }
    ])

    const ok = await send('2', [{ op: 'arrangeBlock', id: 'b', mode: 'title' }])
    expect(ok).toMatchObject({ ok: true, results: [{ op: 'arrangeBlock', moved: 2 }] })

    const bad = await send('3', [{ op: 'arrangeAll', mode: 'espiral' }])
    expect(bad).toMatchObject({ ok: false })
    expect(String(bad['error'])).toMatch(/arrange mode/)
  })

  it('setText through the AI keeps the previous text in the history', async () => {
    const { send, meta } = await aiSession()
    const created = await send('1', [{ op: 'createNote', title: 'Bolo', text: 'receita boa' }])
    const id = (created['results'] as { id: string }[])[0]!.id

    await send('2', [{ op: 'setText', id, text: 'apagado por engano' }])

    expect(meta.history.texts(id)).toEqual(['receita boa'])
  })
})

describe('AI mode: formulas, formatting warnings and links', () => {
  async function aiSession(opened: string[] = []) {
    const channel = new MemoryAiChannel()
    const watcher = new FakeWatcher()
    const repo = new MemoryNoteRepository()
    const session = createSession({
      config: new MemoryConfig(),
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: repo,
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '9.9.9', platform: 'linux' }),
      watcher,
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      createAiChannel: () => channel,
      checkMath: createMathChecker(),
      openExternal: (url) => void opened.push(url)
    })
    await session.openFolder('/notas')
    /** `raw` é o arquivo como a IA o escreveria: aqui os escapes do JSON valem de verdade. */
    async function sendRaw(id: string, raw: string) {
      channel.putCommands(raw, Date.now())
      watcher.trigger({ kind: 'ai' })
      await vi.waitFor(() => expect(channel.result()?.['id']).toBe(id))
      return channel.result()! as { ok: boolean; results: Record<string, unknown>[] }
    }
    await sendRaw('0', '{"id":"0","ops":[{"op":"begin","agent":"Claude","task":"Cards"}]}')
    return { session, sendRaw, repo }
  }

  it('a card with correctly escaped LaTeX is stored as LaTeX, with no warnings', async () => {
    const { sendRaw, repo } = await aiSession()

    const result = await sendRaw(
      '1',
      '{"id":"1","ops":[{"op":"createNote","space":"study","title":"Área de $\\\\pi r^2$","text":"$$\\nA = \\\\frac{b \\\\cdot h}{2}\\n$$"}]}'
    )

    expect(result.ok).toBe(true)
    expect(result.results[0]).not.toHaveProperty('warnings')
    expect([...repo.files.values()]).toEqual(['$$\nA = \\frac{b \\cdot h}{2}\n$$'])
  })

  it('single backslashes (the usual mistake) save the note and come back as warnings', async () => {
    const { sendRaw, repo } = await aiSession()

    const result = await sendRaw(
      '1',
      '{"id":"1","ops":[{"op":"createNote","title":"Ângulo","text":"$\\theta = \\frac{a}{b}$"}]}'
    )

    expect(result.ok).toBe(true)
    const warnings = result.results[0]!['warnings'] as string[]
    expect(warnings.join('\n')).toMatch(/TAB character before "heta"/)
    expect(warnings.join('\n')).toMatch(/form feed character before "rac"/)
    // A nota foi gravada mesmo assim: nada é recusado, a IA corrige em seguida.
    expect([...repo.files.values()]).toHaveLength(1)
  })

  it('a formula that does not render is reported with the reason, for text and for title', async () => {
    const { sendRaw } = await aiSession()
    const created = await sendRaw(
      '1',
      '{"id":"1","ops":[{"op":"createNote","ref":"n","title":"Soma","text":"ok $x^2$ e ruim $\\\\frac{1}{$"}]}'
    )
    const warnings = created.results[0]!['warnings'] as string[]
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^text: the formula "\\frac\{1\}\{" does not render/)

    const fixed = await sendRaw(
      '2',
      '{"id":"2","ops":[{"op":"setText","id":"n","text":"ok $x^2$ e boa $\\\\frac{1}{2}$"}]}'
    )
    expect(fixed.results[0]).not.toHaveProperty('warnings')

    const title = await sendRaw(
      '3',
      '{"id":"3","ops":[{"op":"setTitle","id":"n","title":"Soma $\\\\naoexiste$"}]}'
    )
    expect((title.results[0]!['warnings'] as string[])[0]).toMatch(/^title: the formula/)
  })

  it('ordinary notes with money, tabs and markup never get warnings', async () => {
    const { sendRaw } = await aiSession()
    const result = await sendRaw(
      '1',
      JSON.stringify({
        id: '1',
        ops: [
          {
            op: 'createNote',
            title: 'Orçamento',
            text: '# Custos\n\n| item | valor |\n|---|--:|\n| pão | R$ 5 |\n\ncol1\tcol2\n- [ ] pagar US$10'
          }
        ]
      })
    )
    expect(result.results[0]).not.toHaveProperty('warnings')
  })

  it('opens web and mail links outside the app, and refuses everything else', async () => {
    const opened: string[] = []
    const { session } = await aiSession(opened)

    await session.openExternal('https://exemplo.com/a')
    await session.openExternal('mailto:alguem@exemplo.com')
    for (const bad of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'C:\\Windows\\cmd.exe',
      '',
      ' https://x'
    ]) {
      await expect(session.openExternal(bad)).rejects.toThrow(/não pode ser aberto/)
    }
    await expect(session.openExternal(undefined as never)).rejects.toThrow(/não pode ser aberto/)

    expect(opened).toEqual(['https://exemplo.com/a', 'mailto:alguem@exemplo.com'])
  })
})

describe('createSession (phone sync)', () => {
  const CONFIG = { serverUrl: 'https://sync.example.test', token: 'tok', passphrase: 'frase' }
  let remote: MemoryRemote
  let config: MemoryConfig
  let study: ReturnType<typeof memoryStudy>
  let notified: BoardSummary[]
  let clock: number
  let sessions: ReturnType<typeof createSession>[]

  function build(over: Partial<SessionDeps> = {}) {
    let n = 0
    const session = createSession({
      config,
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date(clock)
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' }),
      watcher: new FakeWatcher(),
      notify: (s) => notified.push(s),
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(clock),
      writeClipboard: () => {},
      createStudy: () =>
        createStudy({
          repo: study,
          scheduler: () => new FakeScheduler(),
          newId: () => `R${++n}`,
          now: () => new Date(clock),
          installId: 'pc1'
        }),
      createPhoneRemote: () => remote,
      phoneSync: { debounceMs: 20, pollMs: 60_000 },
      ...over
    })
    sessions.push(session)
    return session
  }

  const card = (session: ReturnType<typeof createSession>, title = 'Mitose') =>
    session.createNote({
      position: { x: 0, y: 0 },
      title,
      text: 'Pergunta?\n---\nResposta',
      space: 'study'
    })

  beforeEach(() => {
    remote = new MemoryRemote()
    config = new MemoryConfig()
    study = memoryStudy()
    notified = []
    clock = new Date(2026, 10, 3, 10).getTime()
    sessions = []
  })

  afterEach(() => {
    for (const s of sessions) s.dispose()
  })

  it('is off, and harmless, when this build has no sync server client', async () => {
    const session = build({ createPhoneRemote: undefined })

    expect(await session.getPhoneSync()).toMatchObject({ state: 'off' })
    expect(await session.syncPhone()).toMatchObject({ state: 'off' })
    await expect(session.setPhoneSync(CONFIG)).rejects.toThrow(/não está disponível/)
  })

  it('stores the settings, tells the window only whether secrets are set, and syncs the deck', async () => {
    const session = build()
    await session.openFolder('/notas')
    await card(session)

    const info = await session.setPhoneSync(CONFIG)
    const after = await session.syncPhone()

    expect(info).toMatchObject({ serverUrl: CONFIG.serverUrl, tokenSet: true, passphraseSet: true })
    expect(JSON.stringify(info)).not.toContain('frase')
    expect(after).toMatchObject({ state: 'idle', lastError: null })
    expect(config.config.phoneSync).toEqual(CONFIG)

    const snapshot = parseSnapshot(await openSealed(remote.deck?.sealed ?? '', CONFIG.passphrase))
    expect(snapshot?.cards.map((c) => c.title)).toEqual(['Mitose'])
    expect(snapshot?.cards[0]?.text).toBe('Pergunta?\n---\nResposta')
  })

  it('turning it on reports how the first sync went, right away (not a stale "never synced")', async () => {
    const session = build()
    await session.openFolder('/notas')
    await card(session)

    const info = await session.setPhoneSync(CONFIG)

    expect(info).toMatchObject({ state: 'idle', lastError: null })
    expect(info.lastSyncAt).not.toBeNull()
    expect(remote.deck).not.toBeNull()
  })

  it('a refused token shows up the moment you turn it on', async () => {
    const session = build()
    await session.openFolder('/notas')
    remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')

    const info = await session.setPhoneSync(CONFIG)

    expect(info.lastError).toEqual({ kind: 'auth', message: 'Token recusado pelo servidor' })
    expect(info.lastSyncAt).toBeNull()
  })

  it('only Estudos cards go to the phone, never the plain notes', async () => {
    const session = build()
    await session.openFolder('/notas')
    await card(session)
    await session.createNote({
      position: { x: 0, y: 0 },
      title: 'Segredo',
      text: 'x',
      space: 'notes'
    })
    await session.setPhoneSync(CONFIG)

    await session.syncPhone()

    const snapshot = parseSnapshot(await openSealed(remote.deck?.sealed ?? '', CONFIG.passphrase))
    expect(snapshot?.cards.map((c) => c.title)).toEqual(['Mitose'])
  })

  it('reviews made on the phone count here: the card leaves the queue and the window is refreshed', async () => {
    const session = build()
    await session.openFolder('/notas')
    const note = await card(session)
    await session.setPhoneSync(CONFIG)
    expect(await session.getStudyQueue()).toHaveLength(1)
    notified = []
    remote.reviews = [
      {
        id: 'PHONE1',
        noteId: note.id,
        at: new Date(clock).toISOString(),
        rating: 3,
        durationMs: 2000,
        contentHash: 'h',
        installId: 'iphone'
      }
    ]

    const info = await session.syncPhone()

    expect(info.lastImported).toBe(1)
    expect(await session.getStudyQueue()).toEqual([])
    expect(study.reviews.items.has('PHONE1')).toBe(true)
    expect(notified.at(-1)?.notes.find((n) => n.id === note.id)?.study?.status).not.toBe('new')
  })

  it('a review made here goes to the server by itself, after a quiet moment', async () => {
    const session = build()
    await session.openFolder('/notas')
    const note = await card(session)
    await session.setPhoneSync(CONFIG)
    await session.syncPhone()

    await session.reviewCard(note.id, 3, 1500)

    await vi.waitFor(() => expect(remote.reviews.map((r) => r.noteId)).toEqual([note.id]))
  })

  it('opening a folder starts syncing without anyone asking', async () => {
    config.config = { lastFolder: null, recentFolders: [], phoneSync: CONFIG }
    const session = build()

    await session.openFolder('/notas')

    await vi.waitFor(() => expect(remote.deck).not.toBeNull())
  })

  it('a card edit also reaches the phone by itself', async () => {
    config.config = { lastFolder: null, recentFolders: [], phoneSync: CONFIG }
    const session = build()
    await session.openFolder('/notas')
    await vi.waitFor(() => expect(remote.deck).not.toBeNull())
    const before = remote.deck?.fingerprint

    await card(session, 'Nova')

    await vi.waitFor(() => expect(remote.deck?.fingerprint).not.toBe(before))
  })

  it('turning the sync off forgets the secrets and stops sending', async () => {
    const session = build()
    await session.openFolder('/notas')
    await card(session)
    await session.setPhoneSync(CONFIG)
    const sentBefore = remote.deck

    const off = await session.setPhoneSync(null)

    expect(off.state).toBe('off')
    expect(config.config.phoneSync).toBeUndefined()
    expect((await session.syncPhone()).state).toBe('off')
    expect(remote.deck).toBe(sentBefore)
  })

  it('a server that is down never breaks the app: the window gets the error to show', async () => {
    const session = build()
    await session.openFolder('/notas')
    await session.setPhoneSync(CONFIG)
    remote.failNext = new SyncError('network', 'Sem conexão com o servidor')

    const info = await session.syncPhone()

    expect(info.lastError).toEqual({ kind: 'network', message: 'Sem conexão com o servidor' })
    expect(await session.getStudyQueue()).toEqual([])
  })

  it('a review that already reached the server can no longer be undone (it would come back)', async () => {
    const session = build()
    await session.openFolder('/notas')
    const note = await card(session)
    await session.setPhoneSync(CONFIG)
    await session.syncPhone()
    await session.reviewCard(note.id, 3, 1500)
    await session.syncPhone()

    await expect(session.undoReview()).rejects.toThrow(/já foi enviada/)

    expect(await session.getStudyQueue()).toEqual([])
    expect(study.reviews.items.size).toBe(1)
  })

  it('a review not sent yet is undone as always', async () => {
    const session = build({ phoneSync: { debounceMs: 60_000, pollMs: 60_000 } })
    await session.openFolder('/notas')
    const note = await card(session)
    await session.setPhoneSync(CONFIG)
    await session.syncPhone()
    await session.reviewCard(note.id, 3, 1500)

    await expect(session.undoReview()).resolves.toBe(note.id)

    expect(study.reviews.items.size).toBe(0)
    expect(await session.getStudyQueue()).toHaveLength(1)
  })

  it('without phone sync, undo is untouched', async () => {
    const session = build({ createPhoneRemote: undefined })
    await session.openFolder('/notas')
    const note = await card(session)
    await session.reviewCard(note.id, 3, 1500)

    await expect(session.undoReview()).resolves.toBe(note.id)
  })

  it('after dispose nothing is sent any more', async () => {
    const session = build()
    await session.openFolder('/notas')
    const note = await card(session)
    await session.setPhoneSync(CONFIG)
    await session.syncPhone()
    await session.reviewCard(note.id, 3, 1500)

    session.dispose()
    await new Promise((resolve) => setTimeout(resolve, 150))

    expect(remote.reviews).toEqual([])
  })
})

describe('theme through the session', () => {
  function themed(config = new MemoryConfigStore()) {
    const applied: string[] = []
    const session = createSession({
      config,
      folderExists: async () => true,
      pickFolder: async () => null,
      openBoard: () => {
        throw new Error('não esperado')
      },
      appInfo: () => ({ name: 'note-plot', version: '1', platform: 'linux' }),
      watcher: { watch: () => () => {} },
      notify: () => {},
      createSearch: () => createSearch(new NaiveTextIndex()),
      now: () => new Date(),
      writeClipboard: () => {},
      applyTheme: (theme) => applied.push(theme)
    })
    return { session, config, applied }
  }

  it('starts on the system theme', async () => {
    expect(await themed().session.getTheme()).toBe('system')
  })

  it('saves the choice, applies it to the window and keeps the other settings', async () => {
    const { session, config, applied } = themed(
      new MemoryConfigStore({ lastFolder: '/a', recentFolders: ['/a'], installId: 'x' })
    )
    await session.setTheme('dark')
    expect(applied).toEqual(['dark'])
    expect(config.config).toEqual({
      lastFolder: '/a',
      recentFolders: ['/a'],
      installId: 'x',
      theme: 'dark'
    })
    expect(await session.getTheme()).toBe('dark')
  })

  it('refuses a value that is not a theme', async () => {
    const { session, config, applied } = themed()
    await expect(session.setTheme('neon' as never)).rejects.toThrow()
    expect(applied).toEqual([])
    expect(config.saves).toBe(0)
  })
})
