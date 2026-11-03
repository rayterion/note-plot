import { beforeEach, describe, expect, it } from 'vitest'
import { createBoard, type BoardDeps } from './board'
import type { NoteMeta } from './model'
import { MemoryNoteRepository, memoryMetadata } from './testing/memory'

let files: MemoryNoteRepository
let meta: ReturnType<typeof memoryMetadata>
let deps: BoardDeps
let clock: number

beforeEach(() => {
  files = new MemoryNoteRepository()
  meta = memoryMetadata()
  clock = Date.parse('2026-11-03T10:00:00.000Z')
  let n = 0
  deps = {
    notes: files,
    meta,
    newId: () => `ID${String(++n).padStart(3, '0')}`,
    now: () => new Date(clock)
  }
})

function existingMeta(over: Partial<NoteMeta> = {}): NoteMeta {
  return {
    id: 'N1',
    fileName: 'N1-compras.txt',
    position: { x: 10, y: 20 },
    categoryId: null,
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over
  }
}

describe('load', () => {
  it('returns an empty snapshot for an empty folder', async () => {
    await expect(createBoard(deps).load()).resolves.toEqual({ notes: [], blocks: [], links: [] })
  })

  it('joins each .txt with its metadata and derives the title', async () => {
    files.files.set('N1-compras.txt', 'Compras\r\nleite\r\n')
    await meta.notes.write(existingMeta())

    const { notes } = await createBoard(deps).load()

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({
      id: 'N1',
      title: 'Compras',
      text: 'Compras\nleite\n',
      position: { x: 10, y: 20 }
    })
  })

  it('adopts a .txt without metadata as an uncategorized note, keeping its name', async () => {
    files.files.set('compras.txt', 'Compras')

    const { notes } = await createBoard(deps).load()

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ fileName: 'compras.txt', categoryId: null, title: 'Compras' })
    expect(files.files.has('compras.txt')).toBe(true)
    expect(await meta.notes.list()).toHaveLength(1)
  })

  it('gives distinct inbox positions to several orphans', async () => {
    files.files.set('a.txt', 'A')
    files.files.set('b.txt', 'B')

    const { notes } = await createBoard(deps).load()

    expect(notes[0]!.position).not.toEqual(notes[1]!.position)
  })

  it('hides metadata whose .txt is gone but does not delete it', async () => {
    await meta.notes.write(existingMeta())

    const { notes } = await createBoard(deps).load()

    expect(notes).toEqual([])
    expect(meta.notes.items.has('N1')).toBe(true)
  })

  it('returns blocks and links', async () => {
    const block = { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#fc0' }
    await meta.blocks.write(block)

    const snapshot = await createBoard(deps).load()

    expect(snapshot.blocks).toEqual([block])
  })
})

describe('createNote', () => {
  it('writes an app-named .txt and its metadata', async () => {
    const board = createBoard(deps)
    await board.load()

    const note = await board.createNote({ position: { x: 5, y: 6 }, text: 'Ideia boa' })

    expect(note).toMatchObject({
      id: 'ID001',
      fileName: 'ID001-ideia-boa.txt',
      title: 'Ideia boa',
      position: { x: 5, y: 6 },
      categoryId: null,
      createdAt: '2026-11-03T10:00:00.000Z'
    })
    expect(files.files.get('ID001-ideia-boa.txt')).toBe('Ideia boa')
    expect(meta.notes.items.get('ID001')?.fileName).toBe('ID001-ideia-boa.txt')
  })

  it('creates an empty note with the fallback name', async () => {
    const board = createBoard(deps)
    await board.load()

    const note = await board.createNote({ position: { x: 0, y: 0 } })

    expect(note.fileName).toBe('ID001-nota.txt')
    expect(files.files.get('ID001-nota.txt')).toBe('')
  })

  it('places notes of a category near its block, each in its own spot', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 1000, y: 1000 } })

    const a = await board.createNote({ categoryId: block.id })
    const b = await board.createNote({ categoryId: block.id })

    expect(a.categoryId).toBe(block.id)
    expect(a.position).not.toEqual(b.position)
    expect(Math.abs(a.position.x - 1000)).toBeLessThan(1000)
    expect(a.position.y).toBeGreaterThan(1000)
  })

  it('rejects an unknown category', async () => {
    const board = createBoard(deps)
    await board.load()

    await expect(board.createNote({ categoryId: 'nope' })).rejects.toThrow(/categoria/i)
  })
})

describe('updateNoteText', () => {
  it('saves the text with LF line endings', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Título' })

    await board.updateNoteText(note.id, 'Título\r\nlinha 2')

    expect(files.files.get(note.fileName)).toBe('Título\nlinha 2')
  })

  it('renames an app-named file when the title changes', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Velho' })

    const updated = await board.updateNoteText(note.id, 'Novo título')

    expect(updated.fileName).toBe('ID001-novo-titulo.txt')
    expect(files.files.has('ID001-velho.txt')).toBe(false)
    expect(files.files.get('ID001-novo-titulo.txt')).toBe('Novo título')
    expect(meta.notes.items.get(note.id)?.fileName).toBe('ID001-novo-titulo.txt')
  })

  it('keeps the name of a file created outside the app', async () => {
    files.files.set('compras.txt', 'Compras')
    const board = createBoard(deps)
    const { notes } = await board.load()

    const updated = await board.updateNoteText(notes[0]!.id, 'Mercado')

    expect(updated.fileName).toBe('compras.txt')
    expect(files.files.get('compras.txt')).toBe('Mercado')
  })

  it('bumps updatedAt but not createdAt', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    clock += 60_000

    const updated = await board.updateNoteText(note.id, 'x')

    expect(updated.createdAt).toBe(note.createdAt)
    expect(updated.updatedAt).toBe('2026-11-03T10:01:00.000Z')
  })

  it('rejects an unknown note', async () => {
    const board = createBoard(deps)
    await board.load()

    await expect(board.updateNoteText('nope', 'x')).rejects.toThrow(/nota/i)
  })
})

describe('moveNote', () => {
  it('persists the new position', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    await board.moveNote(note.id, { x: 300, y: -40 })

    expect(meta.notes.items.get(note.id)?.position).toEqual({ x: 300, y: -40 })
  })
})

describe('blocks', () => {
  it('creates, renames and moves a block', async () => {
    const board = createBoard(deps)
    await board.load()

    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    await board.updateBlock(block.id, { name: 'Lar' })
    const moved = await board.updateBlock(block.id, { position: { x: 9, y: 9 } })

    expect(moved).toMatchObject({ name: 'Lar', position: { x: 9, y: 9 } })
    expect(meta.blocks.items.get(block.id)).toEqual(moved)
  })

  it('gives each new block a color', async () => {
    const board = createBoard(deps)
    await board.load()

    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })

    expect(block.color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('rejects an unknown block', async () => {
    const board = createBoard(deps)
    await board.load()

    await expect(board.updateBlock('nope', { name: 'x' })).rejects.toThrow(/bloco/i)
  })
})

describe('persistence round trip', () => {
  it('a fresh board over the same storage sees the same state', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryId: block.id, text: 'Lâmpada' })
    await board.moveNote(note.id, { x: 50, y: 60 })

    const reloaded = await createBoard(deps).load()

    expect(reloaded.blocks).toEqual([block])
    expect(reloaded.notes).toEqual([
      expect.objectContaining({ id: note.id, categoryId: block.id, position: { x: 50, y: 60 } })
    ])
  })
})

it('refuses changes before load', async () => {
  await expect(createBoard(deps).createNote({ position: { x: 0, y: 0 } })).rejects.toThrow(/load/)
})
