import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBoard } from '../core/board'
import type { LocalConfig } from '../core/model'
import type { LocalConfigStore } from '../core/ports'
import { MemoryNoteRepository, memoryMetadata } from '../core/testing/memory'
import { createUlid } from '../core/ulid'
import { FsNoteRepository } from './adapters/FsNoteRepository'
import { fsMetadata } from './adapters/FsEntityRepository'
import { JsonLocalConfigStore } from './adapters/JsonLocalConfigStore'
import { folderExists } from './adapters/folderExists'
import { useTempDir } from './adapters/testing'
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

describe('createSession (fakes)', () => {
  let config: MemoryConfig
  let existing: Set<string>
  let deps: SessionDeps

  beforeEach(() => {
    config = new MemoryConfig()
    existing = new Set(['/notas', '/outra'])
    deps = {
      config,
      folderExists: async (f) => existing.has(f),
      pickFolder: vi.fn().mockResolvedValue('/notas'),
      openBoard: () =>
        createBoard({
          notes: new MemoryNoteRepository(),
          meta: memoryMetadata(),
          newId: createUlid(),
          now: () => new Date()
        }),
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' })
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
      snapshot: { notes: [], blocks: [], links: [] }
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
      appInfo: () => ({ name: 'note-plot', version: '1.0.0', platform: 'linux' })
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
    expect(note).toMatchObject({ title: 'Do Windows', text: 'Do Windows\nlinha\n' })

    await session.updateNoteText(note!.id, note!.text + 'nova\r\n')

    expect(await readFile(join(notesDir, 'windows.txt'), 'utf8')).toBe('Do Windows\nlinha\nnova\n')
  })

  it('creates the .txt and its metadata on disk, and finds them after a restart', async () => {
    const { notesDir, deps } = await realSession()
    const first = createSession(deps)
    await first.openFolder(notesDir)
    const block = await first.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await first.createNote({ categoryId: block.id, text: 'Trocar lâmpada' })

    const files = await readdir(notesDir)
    expect(files).toContain(`${note.id}-trocar-lampada.txt`)
    expect(await readdir(join(notesDir, '.noteplot', 'notes'))).toEqual([`${note.id}.json`])

    const second = createSession(deps)
    const startup = await second.getStartup()
    expect(startup).toEqual({ kind: 'open', folder: notesDir })
    const reopened = await second.openFolder(notesDir)
    expect(reopened.ok && reopened.snapshot.notes[0]).toMatchObject({
      id: note.id,
      categoryId: block.id,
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
})
