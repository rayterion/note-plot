import { beforeEach, describe, expect, it } from 'vitest'
import {
  PREVIEW_CHARS,
  createBoard,
  summarizeNote,
  summarizeSnapshot,
  type BoardDeps,
  type NoteBoard
} from './board'
import { contentHash } from './hash'
import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT, distance, inboxAnchor, overlaps, rectAt } from './layout'
import type { NoteMeta } from './model'
import { MemoryNoteRepository, memoryMetadata } from './testing/memory'

/** "Perto do bloco" nos testes: dentro desta distância. */
const NEAR = 800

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
    await expect(createBoard(deps).load()).resolves.toEqual({
      notes: [],
      blocks: [],
      links: [],
      areas: []
    })
  })

  it('joins each .txt with its metadata; the title comes from the metadata, not the text', async () => {
    files.files.set('N1-compras.txt', 'leite\r\npão\r\n')
    await meta.notes.write(existingMeta({ title: 'Compras' }))

    const { notes } = await createBoard(deps).load()

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({
      id: 'N1',
      title: 'Compras',
      text: 'leite\npão\n',
      position: { x: 10, y: 20 }
    })
  })

  it('migrates old metadata without title: the first line becomes the title, the .txt is untouched', async () => {
    files.files.set('N1-compras.txt', 'Compras\nleite')
    await meta.notes.write(existingMeta())

    const { notes } = await createBoard(deps).load()

    expect(notes[0]).toMatchObject({ title: 'Compras', text: 'Compras\nleite' })
    expect(meta.notes.items.get('N1')?.title).toBe('Compras')
    expect(files.files.get('N1-compras.txt')).toBe('Compras\nleite')
  })

  it('adopts a .txt without metadata as an uncategorized note, titled after the file name', async () => {
    files.files.set('compras-do_mes.txt', 'leite e pão')

    const { notes } = await createBoard(deps).load()

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({
      fileName: 'compras-do_mes.txt',
      categoryIds: [],
      title: 'compras do mes',
      text: 'leite e pão'
    })
    expect(files.files.get('compras-do_mes.txt')).toBe('leite e pão')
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

    expect(snapshot.blocks).toEqual([{ ...block, space: 'notes' }])
  })
})

describe('createNote', () => {
  it('writes an app-named .txt and its metadata', async () => {
    const board = createBoard(deps)
    await board.load()

    const note = await board.createNote({
      position: { x: 5, y: 6 },
      title: 'Ideia boa',
      text: 'detalhes'
    })

    expect(note).toMatchObject({
      id: 'ID001',
      fileName: 'ID001-ideia-boa.txt',
      title: 'Ideia boa',
      text: 'detalhes',
      position: { x: 5, y: 6 },
      categoryIds: [],
      createdAt: '2026-11-03T10:00:00.000Z'
    })
    // O .txt guarda só o conteúdo; o título fica no metadado.
    expect(files.files.get('ID001-ideia-boa.txt')).toBe('detalhes')
    expect(meta.notes.items.get('ID001')).toMatchObject({
      fileName: 'ID001-ideia-boa.txt',
      title: 'Ideia boa'
    })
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

    const a = await board.createNote({ categoryIds: [block.id] })
    const b = await board.createNote({ categoryIds: [block.id] })

    expect(a.categoryIds).toEqual([block.id])
    expect(a.position).not.toEqual(b.position)
    expect(Math.abs(a.position.x - 1000)).toBeLessThan(1000)
    expect(a.position.y).toBeGreaterThan(1000)
  })

  it('rejects an unknown category', async () => {
    const board = createBoard(deps)
    await board.load()

    await expect(board.createNote({ categoryIds: ['nope'] })).rejects.toThrow(/categoria/i)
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

  it('editing the text never renames the file (the title lives in the metadata)', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, title: 'Velho', text: 'a' })

    const updated = await board.updateNoteText(note.id, 'Novo conteúdo totalmente diferente')

    expect(updated.fileName).toBe('ID001-velho.txt')
    expect(updated.title).toBe('Velho')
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
    const { block: moved } = await board.moveBlock(block.id, { x: 9, y: 9 })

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
    const note = await board.createNote({ categoryIds: [block.id], text: 'Lâmpada' })
    await board.moveNote(note.id, { x: 500, y: 400 })

    const reloaded = await createBoard(deps).load()

    expect(reloaded.blocks).toEqual([block])
    expect(reloaded.notes).toEqual([
      expect.objectContaining({
        id: note.id,
        categoryIds: [block.id],
        position: { x: 500, y: 400 }
      })
    ])
  })
})

it('refuses changes before load', async () => {
  await expect(createBoard(deps).createNote({ position: { x: 0, y: 0 } })).rejects.toThrow(/load/)
})

describe('no overlap', () => {
  it('nudges a new note away from an existing one', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })

    const b = await board.createNote({ position: { x: 10, y: 10 } })

    expect(overlaps(rectAt(a.position, NOTE_FOOTPRINT), rectAt(b.position, NOTE_FOOTPRINT))).toBe(
      false
    )
  })

  it('a new categorized note skips a slot taken by a free note', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const squatter = await board.createNote({ position: { x: 0, y: BLOCK_FOOTPRINT.h } })

    const note = await board.createNote({ categoryIds: [block.id] })

    expect(note.position).not.toEqual(squatter.position)
  })

  it('nudges a new block away from a note', async () => {
    const board = createBoard(deps)
    await board.load()
    await board.createNote({ position: { x: 0, y: 0 } })

    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })

    expect(
      overlaps(rectAt({ x: 0, y: 0 }, NOTE_FOOTPRINT), rectAt(block.position, BLOCK_FOOTPRINT))
    ).toBe(false)
  })
})

describe('moveNote rules', () => {
  it('keeps a free note exactly where it was dropped on empty space', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    const moved = await board.moveNote(note.id, { x: 3000, y: 3000 })

    expect(moved.position).toEqual({ x: 3000, y: 3000 })
  })

  it('nudges a note dropped on top of another', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })

    const moved = await board.moveNote(b.id, { x: 5, y: 5 })

    expect(
      overlaps(rectAt(a.position, NOTE_FOOTPRINT), rectAt(moved.position, NOTE_FOOTPRINT))
    ).toBe(false)
    expect(meta.notes.items.get(b.id)?.position).toEqual(moved.position)
  })

  it('a note of a category may move around its block', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [block.id] })

    const moved = await board.moveNote(note.id, { x: 400, y: 300 })

    expect(moved.position).toEqual({ x: 400, y: 300 })
  })

  it('a note of a category stays where it is dropped, however far from its block', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [block.id] })

    for (const spot of [
      { x: 5000, y: 5000 },
      { x: -3000, y: -200 },
      { x: 10, y: -4000 },
      { x: -2500, y: 2500 }
    ]) {
      const moved = await board.moveNote(note.id, spot)
      expect(moved.position).toEqual(spot)
      expect(meta.notes.items.get(note.id)?.position).toEqual(spot)
    }
  })
})

describe('arrangeBlock', () => {
  it('lines the notes of the block up in a grid right below it', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const a = await board.createNote({ categoryIds: [casa.id], title: 'A' })
    const b = await board.createNote({ categoryIds: [casa.id], title: 'B' })
    await board.moveNote(a.id, { x: 3000, y: -2000 })
    await board.moveNote(b.id, { x: -1500, y: 4000 })

    const { notes } = await board.arrangeBlock(casa.id)

    const top = BLOCK_FOOTPRINT.h
    expect(notes.map((n) => n.position).sort((p, q) => p.x - q.x)).toEqual([
      { x: 0, y: top },
      { x: NOTE_FOOTPRINT.w, y: top }
    ])
    for (const n of notes) expect(meta.notes.items.get(n.id)?.position).toEqual(n.position)
  })

  it('keeps the reading order the notes had (top to bottom, left to right)', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const ids: string[] = []
    for (const spot of [
      { x: 900, y: 2000 },
      { x: 100, y: 500 },
      { x: 600, y: 500 }
    ]) {
      const n = await board.createNote({ categoryIds: [casa.id] })
      await board.moveNote(n.id, spot)
      ids.push(n.id)
    }

    const { notes } = await board.arrangeBlock(casa.id)

    const byX = [...notes].sort((p, q) => p.position.x - q.position.x).map((n) => n.id)
    expect(byX).toEqual([ids[1], ids[2], ids[0]])
  })

  it('leaves other notes alone and does not cover them', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const loose = await board.createNote({ position: { x: 0, y: BLOCK_FOOTPRINT.h } })
    const member = await board.createNote({ categoryIds: [casa.id] })
    await board.moveNote(member.id, { x: 2000, y: 2000 })

    const { notes } = await board.arrangeBlock(casa.id)

    expect(notes.map((n) => n.id)).toEqual([member.id])
    expect(board.snapshot().notes.find((n) => n.id === loose.id)?.position).toEqual(loose.position)
    expect(
      overlaps(rectAt(loose.position, NOTE_FOOTPRINT), rectAt(notes[0]!.position, NOTE_FOOTPRINT))
    ).toBe(false)
  })

  it('returns where the notes were, to undo', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })
    await board.moveNote(note.id, { x: 2000, y: 2000 })

    const { previous } = await board.arrangeBlock(casa.id)

    expect(previous).toEqual([{ id: note.id, position: { x: 2000, y: 2000 } }])
  })

  it('rejects an unknown block', async () => {
    const board = createBoard(deps)
    await board.load()
    await expect(board.arrangeBlock('nope')).rejects.toThrow(/bloco/i)
  })
})

describe('arrangeAll', () => {
  it('puts every note under its block, and loose notes in a grid left of all blocks', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 1200, y: 0 } })
    const c = await board.createNote({ categoryIds: [casa.id] })
    const t = await board.createNote({ categoryIds: [trabalho.id] })
    const loose1 = await board.createNote({ position: { x: 5000, y: 5000 } })
    const loose2 = await board.createNote({ position: { x: -5000, y: 300 } })
    await board.moveNote(c.id, { x: 3000, y: -3000 })
    await board.moveNote(t.id, { x: -3000, y: 3000 })

    const { notes } = await board.arrangeAll('notes')

    const at = (id: string) => notes.find((n) => n.id === id)!.position
    expect(at(c.id)).toEqual({ x: 0, y: BLOCK_FOOTPRINT.h })
    expect(at(t.id)).toEqual({ x: 1200, y: BLOCK_FOOTPRINT.h })
    for (const id of [loose1.id, loose2.id]) {
      expect(at(id).x + NOTE_FOOTPRINT.w).toBeLessThanOrEqual(0)
      expect(at(id).y).toBe(0)
    }
  })

  it('a note in two blocks goes under the first block (top-left first), once', async () => {
    const board = createBoard(deps)
    await board.load()
    const right = await board.createBlock({ name: 'Direita', position: { x: 1200, y: 0 } })
    const left = await board.createBlock({ name: 'Esquerda', position: { x: 0, y: 0 } })
    const shared = await board.createNote({ categoryIds: [right.id, left.id] })

    const { notes } = await board.arrangeAll('notes')

    expect(notes.filter((n) => n.id === shared.id)).toHaveLength(1)
    expect(notes[0]?.position).toEqual({ x: 0, y: BLOCK_FOOTPRINT.h })
  })

  it('never stacks notes on each other or on blocks', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const perto = await board.createBlock({ name: 'Perto', position: { x: 0, y: 400 } })
    for (let i = 0; i < 7; i++) await board.createNote({ categoryIds: [casa.id] })
    for (let i = 0; i < 3; i++) await board.createNote({ categoryIds: [perto.id] })
    for (let i = 0; i < 4; i++) await board.createNote({ position: { x: i * 50, y: 3000 } })

    const { notes } = await board.arrangeAll('notes')

    const rects = notes.map((n) => rectAt(n.position, NOTE_FOOTPRINT))
    const blocks = [casa, perto].map((b) => rectAt(b.position, BLOCK_FOOTPRINT))
    for (const [i, r] of rects.entries()) {
      expect(blocks.some((b) => overlaps(b, r))).toBe(false)
      expect(rects.some((o, j) => j !== i && overlaps(o, r))).toBe(false)
    }
  })

  it('only touches the given space', async () => {
    const board = createBoard(deps)
    await board.load()
    const study = await board.createNote({ position: { x: 7000, y: 7000 }, space: 'study' })

    await board.arrangeAll('notes')

    expect(board.snapshot().notes.find((n) => n.id === study.id)?.position).toEqual({
      x: 7000,
      y: 7000
    })
  })

  it('without blocks, loose notes are lined up from the origin', async () => {
    const board = createBoard(deps)
    await board.load()
    await board.createNote({ position: { x: 5000, y: 5000 } })

    const { notes } = await board.arrangeAll('notes')

    expect(notes[0]?.position).toEqual({ x: 0, y: 0 })
  })
})

describe('placeNotes (undo of organizing)', () => {
  it('puts the notes back exactly where they were', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const a = await board.createNote({ categoryIds: [casa.id] })
    const b = await board.createNote({ categoryIds: [casa.id] })
    await board.moveNote(a.id, { x: 2000, y: 0 })
    await board.moveNote(b.id, { x: -2000, y: 900 })
    const { previous } = await board.arrangeBlock(casa.id)

    const notes = await board.placeNotes(previous)

    expect(notes.map((n) => n.position)).toEqual([
      { x: 2000, y: 0 },
      { x: -2000, y: 900 }
    ])
    expect(meta.notes.items.get(a.id)?.position).toEqual({ x: 2000, y: 0 })
  })

  it('skips notes deleted meanwhile', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    await board.deleteNote(a.id)

    await expect(board.placeNotes([{ id: a.id, position: { x: 1, y: 1 } }])).resolves.toEqual([])
  })
})

describe('addNoteCategory', () => {
  it('puts an uncategorized note in a block and brings it next to the block', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 3000, y: 0 } })
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    const added = await board.addNoteCategory(note.id, casa.id)

    expect(added.categoryIds).toEqual([casa.id])
    expect(distance(added.position, casa.position)).toBeLessThan(NEAR)
    expect(meta.notes.items.get(note.id)).toMatchObject({
      categoryId: casa.id,
      categoryIds: [casa.id],
      position: added.position
    })
  })

  it('puts a note in a second block without pulling it away from the first', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 3000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })

    const added = await board.addNoteCategory(note.id, trabalho.id)

    expect(added.categoryIds).toEqual([casa.id, trabalho.id])
    expect(added.position).toEqual(note.position)
    expect(meta.notes.items.get(note.id)).toMatchObject({
      categoryId: casa.id,
      categoryIds: [casa.id, trabalho.id]
    })
  })

  it('is a no-op for a block the note is already in', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })
    await board.moveNote(note.id, { x: 300, y: 300 })

    const same = await board.addNoteCategory(note.id, casa.id)

    expect(same).toMatchObject({ categoryIds: [casa.id], position: { x: 300, y: 300 } })
  })

  it('does not stack the attached note on notes already there', async () => {
    const board = createBoard(deps)
    await board.load()
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 3000, y: 0 } })
    const resident = await board.createNote({ categoryIds: [trabalho.id] })
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    const added = await board.addNoteCategory(note.id, trabalho.id)

    expect(
      overlaps(rectAt(resident.position, NOTE_FOOTPRINT), rectAt(added.position, NOTE_FOOTPRINT))
    ).toBe(false)
  })

  it('rejects an unknown block', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    await expect(board.addNoteCategory(note.id, 'nope')).rejects.toThrow(/bloco/i)
  })
})

describe('removeNoteCategory', () => {
  it('takes the note out of one block and keeps the others, in place', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 600, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const removed = await board.removeNoteCategory(note.id, casa.id)

    expect(removed).toMatchObject({ categoryIds: [trabalho.id], position: note.position })
    expect(meta.notes.items.get(note.id)).toMatchObject({
      categoryId: trabalho.id,
      categoryIds: [trabalho.id]
    })
  })

  it('removing the last one leaves an uncategorized note where it was', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })

    const removed = await board.removeNoteCategory(note.id, casa.id)

    expect(removed).toMatchObject({ categoryIds: [], position: note.position })
    expect(meta.notes.items.get(note.id)).toMatchObject({ categoryId: null, categoryIds: [] })
  })

  it('an uncategorized note moves freely afterwards (no pull back)', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })
    await board.removeNoteCategory(note.id, casa.id)

    const moved = await board.moveNote(note.id, { x: 5000, y: 5000 })

    expect(moved.position).toEqual({ x: 5000, y: 5000 })
  })

  it('is a no-op for a block the note is not in', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ position: { x: 900, y: 900 } })

    await expect(board.removeNoteCategory(note.id, casa.id)).resolves.toMatchObject({
      categoryIds: []
    })
  })
})

describe('moveNoteCategory', () => {
  it('moves the note to the new block, physically', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 3000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })

    const moved = await board.moveNoteCategory(note.id, casa.id, trabalho.id)

    expect(moved.categoryIds).toEqual([trabalho.id])
    expect(distance(moved.position, trabalho.position)).toBeLessThan(NEAR)
    expect(meta.notes.items.get(note.id)).toMatchObject({
      categoryId: trabalho.id,
      position: moved.position
    })
  })

  it('swaps only that block, keeping the other categories and the place', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 600, y: 0 } })
    const lazer = await board.createBlock({ name: 'Lazer', position: { x: 3000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const moved = await board.moveNoteCategory(note.id, casa.id, lazer.id)

    expect(moved).toMatchObject({ categoryIds: [lazer.id, trabalho.id], position: note.position })
  })

  it('moving onto a block the note is already in just merges them', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 600, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const moved = await board.moveNoteCategory(note.id, casa.id, trabalho.id)

    expect(moved.categoryIds).toEqual([trabalho.id])
  })

  it('is a no-op for the same block', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })
    await board.moveNote(note.id, { x: 300, y: 300 })

    const same = await board.moveNoteCategory(note.id, casa.id, casa.id)

    expect(same.position).toEqual({ x: 300, y: 300 })
  })

  it('rejects an unknown block', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })

    await expect(board.moveNoteCategory(note.id, casa.id, 'nope')).rejects.toThrow(/bloco/i)
  })
})

describe('a note in two blocks', () => {
  it('is created in both, next to the first, and saved with both', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 3000, y: 0 } })

    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    expect(note.categoryIds).toEqual([casa.id, trabalho.id])
    expect(distance(note.position, casa.position)).toBeLessThan(NEAR)
    expect(meta.notes.items.get(note.id)).toMatchObject({
      categoryId: casa.id,
      categoryIds: [casa.id, trabalho.id]
    })
  })

  it('cannot mix blocks of different spaces', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const bio = await board.createBlock({ name: 'Bio', position: { x: 0, y: 0 }, space: 'study' })

    await expect(board.createNote({ categoryIds: [casa.id, bio.id] })).rejects.toThrow(/espaço/i)
  })

  it('reads back both categories from disk', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 600, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const reloaded = await createBoard(deps).load()

    expect(reloaded.notes.find((n) => n.id === note.id)?.categoryIds).toEqual([
      casa.id,
      trabalho.id
    ])
  })

  it('may sit near either block: dropping it by the second one is not pulled back', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 4000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const moved = await board.moveNote(note.id, { x: 4000, y: 300 })

    expect(moved.position).toEqual({ x: 4000, y: 300 })
  })

  it('dropped far from both, it stays there', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 4000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const moved = await board.moveNote(note.id, { x: 6000, y: 3000 })

    expect(moved.position).toEqual({ x: 6000, y: 3000 })
  })

  it('stays put when one of its blocks is dragged; notes only in that block go along', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 1000, y: 0 } })
    const shared = await board.createNote({ categoryIds: [casa.id, trabalho.id] })
    const only = await board.createNote({ categoryIds: [casa.id] })

    const result = await board.moveBlock(casa.id, { x: 0, y: 500 })

    expect(result.notes.map((n) => n.id)).toEqual([only.id])
    expect(board.snapshot().notes.find((n) => n.id === shared.id)?.position).toEqual(
      shared.position
    )
  })

  it('deleting one of its blocks keeps it in the other; restoring puts it back in both', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 1000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const { trashId, notes } = await board.deleteBlock(casa.id)

    expect(notes).toEqual([expect.objectContaining({ id: note.id, categoryIds: [trabalho.id] })])
    const snapshot = await board.restore(trashId)
    expect(snapshot.notes.find((n) => n.id === note.id)?.categoryIds).toEqual([
      trabalho.id,
      casa.id
    ])
  })

  it('moving it to the other space takes it out of all its blocks', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 1000, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id, trabalho.id] })

    const moved = await board.setNoteSpace(note.id, 'study')

    expect(moved.categoryIds).toEqual([])
  })
})

describe('old metadata (one categoryId only)', () => {
  it('reads as a note in that one block, and is saved in both formats', async () => {
    files.files.set('N1-compras.txt', 'leite')
    await meta.blocks.write({ id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#fff' })
    await meta.notes.write(existingMeta({ title: 'Compras', categoryId: 'B1' }))
    const board = createBoard(deps)

    const { notes } = await board.load()
    await board.moveNote('N1', { x: 100, y: 300 })

    expect(notes[0]?.categoryIds).toEqual(['B1'])
    expect(meta.notes.items.get('N1')).toMatchObject({ categoryId: 'B1', categoryIds: ['B1'] })
  })
})

describe('moveBlock', () => {
  it('drags its notes along, keeping their arrangement', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const a = await board.createNote({ categoryIds: [block.id] })
    const b = await board.createNote({ categoryIds: [block.id] })
    const free = await board.createNote({ position: { x: -2000, y: -2000 } })

    const result = await board.moveBlock(block.id, { x: 500, y: 200 })

    expect(result.block.position).toEqual({ x: 500, y: 200 })
    const moved = Object.fromEntries(result.notes.map((n) => [n.id, n.position]))
    expect(moved[a.id]).toEqual({ x: a.position.x + 500, y: a.position.y + 200 })
    expect(moved[b.id]).toEqual({ x: b.position.x + 500, y: b.position.y + 200 })
    expect(moved[free.id]).toBeUndefined()
    expect(meta.notes.items.get(a.id)?.position).toEqual(moved[a.id])
    expect(meta.blocks.items.get(block.id)?.position).toEqual({ x: 500, y: 200 })
  })
})

describe('links', () => {
  it('creates a note-to-note link', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })

    const link = await board.createLink(a.id, b.id)

    expect(link).toMatchObject({ fromNoteId: a.id, toNoteId: b.id })
    expect(meta.links.items.get(link.id)).toEqual(link)
  })

  it('does not duplicate a link, in either direction', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })
    const first = await board.createLink(a.id, b.id)

    const again = await board.createLink(b.id, a.id)

    expect(again).toEqual(first)
    expect(meta.links.items.size).toBe(1)
  })

  it('rejects a link to itself or to an unknown note', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })

    await expect(board.createLink(a.id, a.id)).rejects.toThrow()
    await expect(board.createLink(a.id, 'nope')).rejects.toThrow(/nota/i)
  })

  it('removes a link', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })
    const link = await board.createLink(a.id, b.id)

    await board.removeLink(link.id)

    expect(meta.links.items.size).toBe(0)
    expect((await createBoard(deps).load()).links).toEqual([])
  })

  it('removing an unknown link is harmless', async () => {
    const board = createBoard(deps)
    await board.load()
    await expect(board.removeLink('nope')).resolves.toBeUndefined()
  })
})

describe('reload', () => {
  it('reports no change when nothing changed outside', async () => {
    const board = createBoard(deps)
    await board.load()
    await board.createNote({ position: { x: 0, y: 0 }, text: 'Oi' })

    const result = await board.reload()

    expect(result.changed).toBe(false)
  })

  it('picks up text edited outside the app', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Oi' })
    files.files.set(note.fileName, 'Editado no outro PC\r\n')

    const result = await board.reload()

    expect(result.changed).toBe(true)
    expect(result.snapshot.notes[0]).toMatchObject({ text: 'Editado no outro PC\n' })
  })

  it('drops a note whose file was deleted outside, keeping its metadata', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    files.files.delete(note.fileName)

    const result = await board.reload()

    expect(result.snapshot.notes).toEqual([])
    expect(meta.notes.items.has(note.id)).toBe(true)
  })

  it('picks up metadata changed by the other machine', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    meta.notes.items.set(note.id, { ...meta.notes.items.get(note.id)!, position: { x: 9, y: 9 } })

    const result = await board.reload()

    expect(result.changed).toBe(true)
    expect(result.snapshot.notes[0]?.position).toEqual({ x: 9, y: 9 })
  })

  it('adopts a new external .txt', async () => {
    const board = createBoard(deps)
    await board.load()
    files.files.set('nova.txt', 'Nova')

    const result = await board.reload()

    expect(result.changed).toBe(true)
    expect(result.snapshot.notes.map((n) => n.fileName)).toEqual(['nova.txt'])
  })

  it('later changes act on the reloaded state', async () => {
    const board = createBoard(deps)
    await board.load()
    files.files.set('nova.txt', 'Nova')
    const { snapshot } = await board.reload()

    const moved = await board.moveNote(snapshot.notes[0]!.id, { x: 7000, y: 7000 })

    expect(moved.position).toEqual({ x: 7000, y: 7000 })
  })
})

describe('snapshot', () => {
  it('returns the current in-memory state without reading the disk', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Oi' })
    files.stats = async () => {
      throw new Error('não deveria ler o disco')
    }

    expect(board.snapshot().notes).toEqual([expect.objectContaining({ id: note.id, text: 'Oi' })])
  })
})

describe('large files', () => {
  it('reload reads only the files whose size or date changed', async () => {
    files.files.set('a.txt', 'A')
    files.files.set('b.txt', 'B')
    const board = createBoard(deps)
    await board.load()
    files.reads = []

    files.files.set('b.txt', 'B editado')
    await board.reload()

    expect(files.reads).toEqual(['b.txt'])
  })

  it('reload with nothing changed reads no file', async () => {
    files.files.set('a.txt', 'A')
    const board = createBoard(deps)
    await board.load()
    files.reads = []

    const { changed } = await board.reload()

    expect(changed).toBe(false)
    expect(files.reads).toEqual([])
  })

  it('each note knows its hash and word count', async () => {
    const board = createBoard(deps)
    await board.load()

    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Um dois\ntrês  quatro' })

    expect(note.words).toBe(4)
    expect(note.hash).toBe(contentHash('Um dois\ntrês  quatro'))
  })
})

describe('summaries (what the window receives)', () => {
  it('carry no full text: only title, a short preview and the size', async () => {
    const board = createBoard(deps)
    await board.load()
    const long = 'palavra '.repeat(6000)

    const note = await board.createNote({
      position: { x: 0, y: 0 },
      title: 'Prompt grande',
      text: long
    })
    const summary = summarizeNote(note)

    expect(summary).not.toHaveProperty('text')
    expect(summary).toMatchObject({ title: 'Prompt grande', words: 6000, long: true })
    expect(summary.preview.length).toBeLessThanOrEqual(PREVIEW_CHARS)
  })

  it('short notes keep their whole content as preview', async () => {
    const board = createBoard(deps)
    await board.load()

    const note = await board.createNote({
      position: { x: 0, y: 0 },
      title: 'Lembrete',
      text: 'comprar pão'
    })

    expect(summarizeNote(note)).toMatchObject({
      title: 'Lembrete',
      preview: 'comprar pão',
      long: false
    })
  })

  it('summarizeSnapshot keeps blocks and links', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })

    const summary = summarizeSnapshot(board.snapshot())

    expect(summary.blocks).toEqual([block])
  })
})

describe('readNote', () => {
  it('returns the full text and its hash, straight from disk', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Antes' })
    files.files.set(note.fileName, 'Mudou no outro PC\r\n')

    const read = await board.readNote(note.id)

    expect(read).toEqual({ text: 'Mudou no outro PC\n', hash: contentHash('Mudou no outro PC\n') })
  })

  it('rejects an unknown note', async () => {
    const board = createBoard(deps)
    await board.load()
    await expect(board.readNote('nope')).rejects.toThrow(/nota/i)
  })
})

describe('saveNoteText', () => {
  it('saves when the disk still has the version the editor started from', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Versão 1' })

    const result = await board.saveNoteText(note.id, 'Versão 2', note.hash)

    expect(result).toMatchObject({ ok: true, note: { text: 'Versão 2' } })
    expect(files.files.get(result.ok ? result.note.fileName : '')).toBe('Versão 2')
  })

  it('reports a conflict and writes nothing when the file changed meanwhile', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Versão 1' })
    files.files.set(note.fileName, 'Editado no Windows')

    const result = await board.saveNoteText(note.id, 'Editado aqui', note.hash)

    expect(result).toEqual({
      ok: false,
      reason: 'conflict',
      disk: { text: 'Editado no Windows', hash: contentHash('Editado no Windows') }
    })
    expect(files.files.get(note.fileName)).toBe('Editado no Windows')
  })

  it('force-saves when no base hash is given (the user chose "keep mine")', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Versão 1' })
    files.files.set(note.fileName, 'Editado no Windows')

    const result = await board.saveNoteText(note.id, 'Editado aqui', null)

    expect(result.ok).toBe(true)
    expect(files.files.get(result.ok ? result.note.fileName : '')).toBe('Editado aqui')
  })

  it('a conflicting file that was deleted outside is also a conflict', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Versão 1' })
    files.files.delete(note.fileName)

    const result = await board.saveNoteText(note.id, 'Editado aqui', note.hash)

    expect(result).toEqual({ ok: false, reason: 'conflict', disk: null })
  })
})

describe('setNoteHighlights', () => {
  async function withNote() {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Pagar conta' })
    return { board, note }
  }

  it('is optional: a new note has no date and none is written', async () => {
    const { note } = await withNote()

    expect(note.highlightDate).toBeNull()
    expect(meta.notes.items.get(note.id)).not.toHaveProperty('highlightDate')
  })

  it('keeps the date in the metadata, never in the .txt', async () => {
    const { board, note } = await withNote()

    const [updated] = await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    expect(updated).toMatchObject({ id: note.id, highlightDate: '2026-11-10' })
    expect(meta.notes.items.get(note.id)).toMatchObject({ highlightDate: '2026-11-10' })
    expect(files.files.get(note.fileName)).toBe('Pagar conta')
  })

  it('removing the date leaves no trace in the metadata', async () => {
    const { board, note } = await withNote()
    await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    const [updated] = await board.setNoteHighlights([{ id: note.id, date: null }])

    expect(updated?.highlightDate).toBeNull()
    expect(meta.notes.items.get(note.id)).not.toHaveProperty('highlightDate')
  })

  it('does not count as an edit of the note', async () => {
    const { board, note } = await withNote()
    clock += 60_000

    const [updated] = await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    expect(updated?.updatedAt).toBe(note.updatedAt)
  })

  it('changes several notes at once and returns only the ones that changed', async () => {
    const { board, note } = await withNote()
    const other = await board.createNote({ position: { x: 300, y: 0 } })
    await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    const changed = await board.setNoteHighlights([
      { id: note.id, date: '2026-11-10' },
      { id: other.id, date: '2026-11-11' }
    ])

    expect(changed.map((n) => n.id)).toEqual([other.id])
  })

  it('rejects an invalid date without writing any of the changes', async () => {
    const { board, note } = await withNote()
    const other = await board.createNote({ position: { x: 300, y: 0 } })

    await expect(
      board.setNoteHighlights([
        { id: other.id, date: '2026-11-10' },
        { id: note.id, date: '2026-02-30' }
      ])
    ).rejects.toThrow(/data/i)

    expect(meta.notes.items.get(other.id)).not.toHaveProperty('highlightDate')
  })

  it('ignores a note that no longer exists, so "dismiss all" still finishes', async () => {
    const { board, note } = await withNote()
    await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    const changed = await board.setNoteHighlights([
      { id: 'SUMIU', date: null },
      { id: note.id, date: null }
    ])

    expect(changed.map((n) => n.id)).toEqual([note.id])
  })

  it.each([
    ['editing the text', (b, id) => b.updateNoteText(id, 'Novo texto')],
    ['renaming', (b, id) => b.setNoteTitle(id, 'Outro título')],
    ['moving', (b, id) => b.moveNote(id, { x: 900, y: 900 })],
    ['changing the style', (b, id) => b.setNoteStyle(id, { color: 'azul' })],
    ['moving to the other tab', (b, id) => b.setNoteSpace(id, 'study')]
  ] satisfies [string, (b: NoteBoard, id: string) => Promise<unknown>][])(
    'keeps the date after %s',
    async (_label, change) => {
      const { board, note } = await withNote()
      await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

      await change(board, note.id)

      expect(board.snapshot().notes[0]?.highlightDate).toBe('2026-11-10')
      expect(meta.notes.items.get(note.id)).toMatchObject({ highlightDate: '2026-11-10' })
    }
  )

  it('comes back from the trash with the note', async () => {
    const { board, note } = await withNote()
    await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    const { trashId } = await board.deleteNote(note.id)
    const snapshot = await board.restore(trashId)

    expect(snapshot.notes[0]?.highlightDate).toBe('2026-11-10')
  })

  it('survives closing and reopening the folder', async () => {
    const { board, note } = await withNote()
    await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    const { notes } = await createBoard(deps).load()

    expect(notes[0]?.highlightDate).toBe('2026-11-10')
    expect(notes[0]?.id).toBe(note.id)
  })

  it('old metadata without the field reads as no date', async () => {
    files.files.set('N1-a.txt', 'A')
    await meta.notes.write(existingMeta({ fileName: 'N1-a.txt', title: 'A' }))

    const { notes } = await createBoard(deps).load()

    expect(notes[0]?.highlightDate).toBeNull()
  })

  it('a garbled date reads as no date and the note keeps its place', async () => {
    files.files.set('N1-a.txt', 'A')
    await meta.notes.write(
      existingMeta({ fileName: 'N1-a.txt', title: 'A', highlightDate: 'amanhã' })
    )

    const { notes } = await createBoard(deps).load()

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ id: 'N1', position: { x: 10, y: 20 }, highlightDate: null })
  })

  it('a date set on another machine counts as a change on reload', async () => {
    const { board, note } = await withNote()
    await meta.notes.write({ ...meta.notes.items.get(note.id)!, highlightDate: '2026-11-10' })

    const { changed, snapshot } = await board.reload()

    expect(changed).toBe(true)
    expect(snapshot.notes[0]?.highlightDate).toBe('2026-11-10')
  })

  it('the summary sent to the window carries the date', async () => {
    const { board, note } = await withNote()
    const [updated] = await board.setNoteHighlights([{ id: note.id, date: '2026-11-10' }])

    expect(summarizeNote(updated!).highlightDate).toBe('2026-11-10')
  })
})

describe('setNoteStyle', () => {
  it('sets color and icon, kept in the metadata (never in the .txt)', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Prompt' })

    const styled = await board.setNoteStyle(note.id, { color: 'azul', icon: 'prompt' })

    expect(styled).toMatchObject({ color: 'azul', icon: 'prompt' })
    expect(meta.notes.items.get(note.id)).toMatchObject({ color: 'azul', icon: 'prompt' })
    expect(files.files.get(note.fileName)).toBe('Prompt')
  })

  it('clears with null and keeps the other field', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    await board.setNoteStyle(note.id, { color: 'azul', icon: 'prompt' })

    const cleared = await board.setNoteStyle(note.id, { color: null })

    expect(cleared).toMatchObject({ color: null, icon: 'prompt' })
  })

  it('rejects colors and icons outside the fixed sets', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    await expect(board.setNoteStyle(note.id, { color: '#f00' as never })).rejects.toThrow(/cor/i)
    await expect(board.setNoteStyle(note.id, { icon: '🤖' as never })).rejects.toThrow(/ícone/i)
  })

  it('old metadata without style reads as no color and no icon', async () => {
    files.files.set('N1-a.txt', 'A')
    await meta.notes.write({
      id: 'N1',
      fileName: 'N1-a.txt',
      position: { x: 0, y: 0 },
      categoryId: null,
      tags: [],
      createdAt: '',
      updatedAt: ''
    })

    const { notes } = await createBoard(deps).load()

    expect(notes[0]).toMatchObject({ color: null, icon: null })
  })
})

describe('setNoteTitle', () => {
  it('changes the title in the metadata and renames an app-named file, keeping the content', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({
      position: { x: 0, y: 0 },
      title: 'Velho',
      text: 'conteúdo'
    })

    const renamed = await board.setNoteTitle(note.id, '  Novo título  ')

    expect(renamed).toMatchObject({ title: 'Novo título', fileName: 'ID001-novo-titulo.txt' })
    expect(files.files.has('ID001-velho.txt')).toBe(false)
    expect(files.files.get('ID001-novo-titulo.txt')).toBe('conteúdo')
    expect(meta.notes.items.get(note.id)).toMatchObject({
      title: 'Novo título',
      fileName: 'ID001-novo-titulo.txt'
    })
  })

  it('keeps the name of a file created outside the app', async () => {
    files.files.set('compras.txt', 'leite')
    const board = createBoard(deps)
    const { notes } = await board.load()

    const renamed = await board.setNoteTitle(notes[0]!.id, 'Mercado')

    expect(renamed).toMatchObject({ title: 'Mercado', fileName: 'compras.txt' })
    expect(files.files.get('compras.txt')).toBe('leite')
  })

  it('an empty title is allowed (file falls back to "nota")', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, title: 'Algo' })

    const renamed = await board.setNoteTitle(note.id, '   ')

    expect(renamed).toMatchObject({ title: '', fileName: 'ID001-nota.txt' })
  })

  it('renaming a note whose file vanished does not invent content', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, title: 'A', text: 'x' })
    files.files.delete(note.fileName)

    await expect(board.setNoteTitle(note.id, 'B')).rejects.toThrow(/arquivo/i)
  })
})

describe('spaces (Notas | Estudos)', () => {
  it('notes and blocks default to the Notas space; old metadata without space reads as Notas', async () => {
    files.files.set('N1-a.txt', 'a')
    await meta.notes.write(existingMeta({ fileName: 'N1-a.txt', title: 'A' }))
    const board = createBoard(deps)

    const { notes } = await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })

    expect(notes[0]!.space).toBe('notes')
    expect(block.space).toBe('notes')
  })

  it('creates notes and blocks directly in the Estudos space', async () => {
    const board = createBoard(deps)
    await board.load()

    const block = await board.createBlock({
      name: 'Biologia',
      position: { x: 0, y: 0 },
      space: 'study'
    })
    const note = await board.createNote({ categoryIds: [block.id], title: 'Mitose' })

    expect(block.space).toBe('study')
    expect(note.space).toBe('study')
  })

  it('a note created in a block takes the space of the block', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Bio', position: { x: 0, y: 0 }, space: 'study' })

    const note = await board.createNote({ categoryIds: [block.id], space: 'notes' })

    expect(note.space).toBe('study')
  })

  it('overlap rules are per space: a study note may sit where a Notas note is', async () => {
    const board = createBoard(deps)
    await board.load()
    await board.createNote({ position: { x: 0, y: 0 } })

    const study = await board.createNote({ position: { x: 0, y: 0 }, space: 'study' })

    expect(study.position).toEqual({ x: 0, y: 0 })
  })

  it('moving a note to the other space drops its category and puts it in that space inbox', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [block.id], title: 'Mitose' })

    const moved = await board.setNoteSpace(note.id, 'study')

    expect(moved).toMatchObject({ space: 'study', categoryIds: [] })
    expect(moved.position).toEqual(inboxAnchor())
    expect(meta.notes.items.get(note.id)).toMatchObject({
      space: 'study',
      categoryId: null,
      categoryIds: []
    })
  })

  it('moving to the same space is a no-op', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 500, y: 500 } })

    const same = await board.setNoteSpace(note.id, 'notes')

    expect(same.position).toEqual({ x: 500, y: 500 })
  })

  it('moving to another space removes its links (no links across spaces)', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })
    await board.createLink(a.id, b.id)

    await board.setNoteSpace(a.id, 'study')

    expect(board.snapshot().links).toEqual([])
    expect(meta.links.items.size).toBe(0)
  })

  it('refuses a link between notes of different spaces', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 0, y: 0 }, space: 'study' })

    await expect(board.createLink(a.id, b.id)).rejects.toThrow(/espaço/i)
  })

  it('refuses to put a note in a block of another space', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Bio', position: { x: 0, y: 0 }, space: 'study' })
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    await expect(board.addNoteCategory(note.id, block.id)).rejects.toThrow(/espaço/i)
  })
})

describe('deleting (to the trash, with undo)', () => {
  it('deleting a note moves its text, metadata and links to the trash, then removes them', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({
      position: { x: 0, y: 0 },
      title: 'Apagar',
      text: 'conteúdo'
    })
    const b = await board.createNote({ position: { x: 1000, y: 0 }, title: 'Fica' })
    await board.createLink(a.id, b.id)

    const { trashId } = await board.deleteNote(a.id)

    expect(files.files.has(a.fileName)).toBe(false)
    expect(meta.notes.items.has(a.id)).toBe(false)
    expect(meta.links.items.size).toBe(0)
    expect(board.snapshot().notes.map((n) => n.id)).toEqual([b.id])
    const trashed = await meta.trash.get(trashId)
    expect(trashed).toMatchObject({
      content: 'conteúdo',
      entry: { kind: 'note', note: { id: a.id, title: 'Apagar' }, links: [{ fromNoteId: a.id }] }
    })
  })

  it('restoring brings the note back as it was: same file, content, position and links', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({
      position: { x: 300, y: 300 },
      title: 'Volta',
      text: 'conteúdo'
    })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })
    await board.createLink(a.id, b.id)
    const { trashId } = await board.deleteNote(a.id)

    const snapshot = await board.restore(trashId)

    expect(snapshot.notes.find((n) => n.id === a.id)).toMatchObject({
      fileName: a.fileName,
      text: 'conteúdo',
      title: 'Volta',
      position: { x: 300, y: 300 }
    })
    expect(snapshot.links).toHaveLength(1)
    expect(await meta.trash.get(trashId)).toBeNull()
  })

  it('restoring when the file name was taken meanwhile uses another name, keeping both', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 }, title: 'Nota', text: 'antiga' })
    const { trashId } = await board.deleteNote(a.id)
    files.files.set(a.fileName, 'outro arquivo com o mesmo nome')

    const snapshot = await board.restore(trashId)

    const restored = snapshot.notes.find((n) => n.id === a.id)!
    expect(restored.fileName).not.toBe(a.fileName)
    expect(files.files.get(restored.fileName)).toBe('antiga')
    expect(files.files.get(a.fileName)).toBe('outro arquivo com o mesmo nome')
  })

  it('a link to a note that is gone is not restored', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 1000, y: 0 } })
    await board.createLink(a.id, b.id)
    const { trashId } = await board.deleteNote(a.id)
    await board.deleteNote(b.id)

    const snapshot = await board.restore(trashId)

    expect(snapshot.links).toEqual([])
  })

  it('deleting a category keeps its notes, uncategorized and in place', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [block.id], title: 'Lâmpada' })

    const { trashId, notes } = await board.deleteBlock(block.id)

    expect(meta.blocks.items.has(block.id)).toBe(false)
    expect(notes).toEqual([
      expect.objectContaining({ id: note.id, categoryIds: [], position: note.position })
    ])
    expect(board.snapshot().notes[0]).toMatchObject({ categoryIds: [] })
    expect(files.files.get(note.fileName)).toBe('')
    expect((await meta.trash.get(trashId))?.entry).toMatchObject({
      kind: 'block',
      noteIds: [note.id]
    })
  })

  it('restoring a category brings the block back and puts its notes back in it', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [block.id] })
    const { trashId } = await board.deleteBlock(block.id)

    const snapshot = await board.restore(trashId)

    expect(snapshot.blocks.map((b) => b.id)).toEqual([block.id])
    expect(snapshot.notes.find((n) => n.id === note.id)?.categoryIds).toEqual([block.id])
  })

  it('restoring a category adds it back to notes that were put in another block meanwhile', async () => {
    const board = createBoard(deps)
    await board.load()
    const casa = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const note = await board.createNote({ categoryIds: [casa.id] })
    const { trashId } = await board.deleteBlock(casa.id)
    const trabalho = await board.createBlock({ name: 'Trabalho', position: { x: 2000, y: 0 } })
    await board.addNoteCategory(note.id, trabalho.id)

    const snapshot = await board.restore(trashId)

    expect(snapshot.notes.find((n) => n.id === note.id)?.categoryIds).toEqual([
      trabalho.id,
      casa.id
    ])
  })

  it('deleting a note whose file already vanished still works', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 }, text: 'x' })
    files.files.delete(a.fileName)

    await expect(board.deleteNote(a.id)).resolves.toMatchObject({ trashId: expect.any(String) })
  })

  it('unknown ids are rejected', async () => {
    const board = createBoard(deps)
    await board.load()
    await expect(board.deleteNote('nope')).rejects.toThrow(/nota/i)
    await expect(board.deleteBlock('nope')).rejects.toThrow(/bloco/i)
    await expect(board.restore('nope')).rejects.toThrow(/lixeira/i)
  })
})

describe('trash screen (list, restore later, empty)', () => {
  it('lists deleted notes and categories, newest first, with what the window shows', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const inBlock = await board.createNote({ categoryIds: [block.id], title: 'Lâmpada' })
    const study = await board.createNote({ position: { x: 900, y: 0 }, title: 'Verbos' })
    await board.setNoteSpace(study.id, 'study')
    await board.deleteNote(study.id)
    clock += 60_000
    await board.deleteBlock(block.id)

    const items = await board.listTrash()

    expect(items).toEqual([
      {
        id: expect.any(String),
        kind: 'block',
        title: 'Casa',
        space: 'notes',
        deletedAt: '2026-11-03T10:01:00.000Z',
        noteCount: 1
      },
      {
        id: expect.any(String),
        kind: 'note',
        title: 'Verbos',
        space: 'study',
        deletedAt: '2026-11-03T10:00:00.000Z',
        noteCount: 0
      }
    ])
    expect(inBlock.categoryIds).toEqual([block.id])
  })

  it('an old entry without a title is listed by its file name, without .txt', async () => {
    const board = createBoard(deps)
    await board.load()
    await meta.trash.put(
      {
        id: 'T1',
        deletedAt: '2026-11-01T00:00:00.000Z',
        kind: 'note',
        note: existingMeta({ fileName: 'lista de compras.txt' }),
        links: []
      },
      'leite'
    )

    expect((await board.listTrash())[0]).toMatchObject({
      title: 'lista de compras',
      space: 'notes'
    })
  })

  it('restoring from the list days later works like undo', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 }, title: 'Antiga', text: 'texto' })
    await board.deleteNote(a.id)
    clock += 10 * 86_400_000
    await board.createNote({ position: { x: 900, y: 0 }, title: 'Nova' })

    const [item] = await board.listTrash()
    const snapshot = await board.restore(item!.id)

    expect(snapshot.notes.map((n) => n.title).sort()).toEqual(['Antiga', 'Nova'])
    expect(await board.listTrash()).toEqual([])
  })

  it('emptying removes everything in the trash for good and says how many', async () => {
    const board = createBoard(deps)
    await board.load()
    const a = await board.createNote({ position: { x: 0, y: 0 }, title: 'A' })
    const b = await board.createNote({ position: { x: 900, y: 0 }, title: 'B' })
    const keep = await board.createNote({ position: { x: 1800, y: 0 }, title: 'Fica' })
    await board.deleteNote(a.id)
    await board.deleteNote(b.id)

    expect(await board.emptyTrash()).toBe(2)

    expect(await board.listTrash()).toEqual([])
    expect(meta.trash.items.size).toBe(0)
    // As notas fora da lixeira não são tocadas.
    expect(board.snapshot().notes.map((n) => n.id)).toEqual([keep.id])
    expect(files.files.has(keep.fileName)).toBe(true)
  })

  it('emptying an empty trash does nothing', async () => {
    const board = createBoard(deps)
    await board.load()
    expect(await board.emptyTrash()).toBe(0)
  })
})

describe('setNoteTags', () => {
  it('stores clean tags in the metadata, without touching the text or the edit date', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, title: 'A', text: 'corpo' })
    clock += 60_000

    const tagged = await board.setNoteTags(note.id, ['#Urgente', ' casa ', 'urgente', ''])

    expect(tagged.tags).toEqual(['Urgente', 'casa'])
    expect(tagged.updatedAt).toBe(note.updatedAt)
    expect(meta.notes.items.get(note.id)?.tags).toEqual(['Urgente', 'casa'])
    expect(files.files.get(note.fileName)).toBe('corpo')
  })

  it('an empty list removes every tag', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    await board.setNoteTags(note.id, ['a'])

    expect((await board.setNoteTags(note.id, [])).tags).toEqual([])
  })

  it('survives a reload', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })
    await board.setNoteTags(note.id, ['ideia'])

    const { notes } = await createBoard(deps).load()

    expect(notes[0]?.tags).toEqual(['ideia'])
  })

  it('rejects something that is not a list of texts, and an unknown note', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    await expect(board.setNoteTags(note.id, 'a' as never)).rejects.toThrow(/lista/)
    await expect(board.setNoteTags(note.id, [1] as never)).rejects.toThrow(/lista/)
    await expect(board.setNoteTags('NOPE', ['a'])).rejects.toThrow(/não encontrada/)
    expect(meta.notes.items.get(note.id)?.tags).toEqual([])
  })

  it('the summary the window receives carries the tags', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 } })

    expect(summarizeNote(await board.setNoteTags(note.id, ['x'])).tags).toEqual(['x'])
  })
})

describe('duplicateNote', () => {
  it('copies text, blocks, color, icon and tags to a new file right beside the original', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Prompts', position: { x: 0, y: 0 } })
    const source = await board.createNote({
      categoryIds: [block.id],
      title: 'Revisão de código',
      text: 'Revise {{arquivo}}'
    })
    await board.setNoteStyle(source.id, { color: 'azul', icon: 'prompt' })
    await board.setNoteTags(source.id, ['ia'])
    clock += 60_000

    const copy = await board.duplicateNote(source.id)

    expect(copy).toMatchObject({
      title: 'Revisão de código (cópia)',
      text: 'Revise {{arquivo}}',
      categoryIds: [block.id],
      color: 'azul',
      icon: 'prompt',
      tags: ['ia'],
      space: 'notes',
      createdAt: '2026-11-03T10:01:00.000Z'
    })
    expect(copy.id).not.toBe(source.id)
    expect(copy.fileName).toBe(`${copy.id}-revisao-de-codigo-copia.txt`)
    expect(files.files.get(copy.fileName)).toBe('Revise {{arquivo}}')
    expect(files.files.get(source.fileName)).toBe('Revise {{arquivo}}')
    expect(copy.position).toEqual({
      x: source.position.x + NOTE_FOOTPRINT.w,
      y: source.position.y
    })
  })

  it('never lands on top of another card', async () => {
    const board = createBoard(deps)
    await board.load()
    const source = await board.createNote({ position: { x: 0, y: 0 }, title: 'A' })
    const neighbor = await board.createNote({ position: { x: NOTE_FOOTPRINT.w, y: 0 } })

    const copy = await board.duplicateNote(source.id)

    for (const other of [source, neighbor]) {
      expect(
        overlaps(rectAt(copy.position, NOTE_FOOTPRINT), rectAt(other.position, NOTE_FOOTPRINT))
      ).toBe(false)
    }
  })

  it('copies what is on disk now, even if it changed outside the app', async () => {
    const board = createBoard(deps)
    await board.load()
    const source = await board.createNote({ position: { x: 0, y: 0 }, text: 'antes' })
    files.files.set(source.fileName, 'editado por fora\r\n')

    expect((await board.duplicateNote(source.id)).text).toBe('editado por fora\n')
  })

  it('does not copy wires, the highlight date or a block that no longer exists', async () => {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'B', position: { x: 0, y: 0 } })
    const source = await board.createNote({ categoryIds: [block.id], title: 'A' })
    const other = await board.createNote({ position: { x: 900, y: 900 }, title: 'B' })
    await board.createLink(source.id, other.id)
    await board.setNoteHighlights([{ id: source.id, date: '2026-12-01' }])
    meta.blocks.items.delete(block.id)
    await board.reload()

    const copy = await board.duplicateNote(source.id)

    expect(copy.categoryIds).toEqual([])
    expect(copy.highlightDate).toBeNull()
    expect(board.snapshot().links).toHaveLength(1)
  })

  it('an untitled note stays untitled; a study card is copied into the study tab', async () => {
    const board = createBoard(deps)
    await board.load()
    const source = await board.createNote({ position: { x: 0, y: 0 }, text: 'x', space: 'study' })

    const copy = await board.duplicateNote(source.id)

    expect(copy.title).toBe('')
    expect(copy.space).toBe('study')
  })

  it('duplicating a copy keeps adding the suffix, and each has its own file', async () => {
    const board = createBoard(deps)
    await board.load()
    const source = await board.createNote({ position: { x: 0, y: 0 }, title: 'A' })
    const first = await board.duplicateNote(source.id)
    const second = await board.duplicateNote(first.id)

    expect(second.title).toBe('A (cópia) (cópia)')
    expect(new Set([source.fileName, first.fileName, second.fileName]).size).toBe(3)
  })

  it('fails for an unknown note or a file that vanished, creating nothing', async () => {
    const board = createBoard(deps)
    await board.load()
    const source = await board.createNote({ position: { x: 0, y: 0 }, title: 'A' })
    files.files.delete(source.fileName)

    await expect(board.duplicateNote(source.id)).rejects.toThrow(/não encontrado/)
    await expect(board.duplicateNote('NOPE')).rejects.toThrow(/não encontrada/)
    expect(board.snapshot().notes).toHaveLength(1)
    expect(files.files.size).toBe(0)
  })
})

describe('checklists', () => {
  it('the note says how many tasks it has and how many are done', async () => {
    const board = createBoard(deps)
    await board.load()
    const list = await board.createNote({ position: { x: 0, y: 0 }, text: '[x] a\n[ ] b' })
    const plain = await board.createNote({ position: { x: 900, y: 0 }, text: 'só texto' })

    expect(list.checks).toEqual({ done: 1, total: 2 })
    expect(plain.checks).toBeNull()
    expect(summarizeNote(list).checks).toEqual({ done: 1, total: 2 })
  })

  it('the progress is derived from the text: it is never written to the metadata', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })

    expect(meta.notes.items.get(note.id)).not.toHaveProperty('checks')
  })

  it('toggling a task rewrites only that mark and counts as an edit', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: 'Lista\n[ ] a\n[ ] b' })
    clock += 60_000

    const result = await board.toggleNoteCheck(note.id, 1, note.hash)

    expect(result).toMatchObject({
      ok: true,
      note: { text: 'Lista\n[ ] a\n[x] b', checks: { done: 1, total: 2 } }
    })
    expect(files.files.get(note.fileName)).toBe('Lista\n[ ] a\n[x] b')
    expect(result.ok && result.note.updatedAt).toBe('2026-11-03T10:01:00.000Z')
  })

  it('reports a conflict, writing nothing, when the file changed since the card was drawn', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })
    files.files.set(note.fileName, '[ ] outra coisa')

    const result = await board.toggleNoteCheck(note.id, 0, note.hash)

    expect(result).toMatchObject({ ok: false, reason: 'conflict' })
    expect(files.files.get(note.fileName)).toBe('[ ] outra coisa')
  })

  it('without a base hash it toggles what is on disk now', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })
    files.files.set(note.fileName, 'novo\n[ ] a')

    const result = await board.toggleNoteCheck(note.id, 0, null)

    expect(result.ok).toBe(true)
    expect(files.files.get(note.fileName)).toBe('novo\n[x] a')
  })

  it('a task that is not there is an error, and a deleted file is a conflict', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })

    await expect(board.toggleNoteCheck(note.id, 5, note.hash)).rejects.toThrow(/tarefa/)
    expect(files.files.get(note.fileName)).toBe('[ ] a')

    files.files.delete(note.fileName)
    expect(await board.toggleNoteCheck(note.id, 0, note.hash)).toEqual({
      ok: false,
      reason: 'conflict',
      disk: null
    })
  })

  it('a reload after an outside edit recounts the tasks', async () => {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, text: '[ ] a' })
    files.files.set(note.fileName, '[x] a\n[x] b')

    const { snapshot } = await board.reload()

    expect(snapshot.notes[0]?.checks).toEqual({ done: 2, total: 2 })
  })
})

describe('version history', () => {
  const MIN = 60_000

  async function boardWithNote(text = 'versão 1') {
    const board = createBoard(deps)
    await board.load()
    const note = await board.createNote({ position: { x: 0, y: 0 }, title: 'Prompt', text })
    return { board, note }
  }

  it('keeps the text that a save overwrites', async () => {
    const { board, note } = await boardWithNote()
    clock += MIN

    await board.saveNoteText(note.id, 'versão 2', note.hash)

    const versions = await board.listVersions(note.id)
    expect(versions).toHaveLength(1)
    expect(versions[0]?.savedAt).toBe('2026-11-03T10:01:00.000Z')
    expect(await board.readVersion(note.id, versions[0]!.id)).toBe('versão 1')
  })

  it('a new note, or a save that changes nothing, keeps no version', async () => {
    const { board, note } = await boardWithNote()

    await board.saveNoteText(note.id, 'versão 1', note.hash)

    expect(await board.listVersions(note.id)).toEqual([])
  })

  it('an empty note being filled in keeps no version of the emptiness', async () => {
    const { board, note } = await boardWithNote('')

    await board.saveNoteText(note.id, 'primeiro texto', note.hash)

    expect(await board.listVersions(note.id)).toEqual([])
  })

  it('autosaves in a row keep only the text from before the editing session', async () => {
    const { board, note } = await boardWithNote()
    let hash = note.hash
    for (const text of ['versão 1 a', 'versão 1 ab', 'versão 1 abc']) {
      clock += 1000
      const result = await board.saveNoteText(note.id, text, hash)
      if (result.ok) hash = result.note.hash
    }

    expect(meta.history.texts(note.id)).toEqual(['versão 1'])
  })

  it('a later editing session keeps one more version', async () => {
    const { board, note } = await boardWithNote()
    const second = await board.saveNoteText(note.id, 'versão 2', note.hash)
    clock += 10 * MIN

    await board.saveNoteText(note.id, 'versão 3', second.ok ? second.note.hash : null)

    expect(meta.history.texts(note.id)).toEqual(['versão 1', 'versão 2'])
  })

  it('"keep mine" in a conflict keeps the disk version that is overwritten', async () => {
    const { board, note } = await boardWithNote()
    files.files.set(note.fileName, 'editado no Windows')

    await board.saveNoteText(note.id, 'editado aqui', null)

    expect(meta.history.texts(note.id)).toEqual(['editado no Windows'])
  })

  it('a conflict writes nothing, not even a version', async () => {
    const { board, note } = await boardWithNote()
    files.files.set(note.fileName, 'editado no Windows')

    await board.saveNoteText(note.id, 'editado aqui', note.hash)

    expect(await board.listVersions(note.id)).toEqual([])
  })

  it('restoring puts the old text back and keeps the current one, so it can be undone', async () => {
    const { board, note } = await boardWithNote()
    const saved = await board.saveNoteText(note.id, 'versão 2', note.hash)
    const [first] = await board.listVersions(note.id)
    clock += 1000

    const restored = await board.restoreVersion(note.id, first!.id)

    expect(restored.text).toBe('versão 1')
    expect(restored.hash).toBe(note.hash)
    expect(files.files.get(note.fileName)).toBe('versão 1')
    expect(meta.history.texts(note.id)).toEqual(['versão 1', 'versão 2'])
    expect(saved.ok).toBe(true)
  })

  it('restoring the version that is already the current text changes nothing', async () => {
    const { board, note } = await boardWithNote()
    await board.saveNoteText(note.id, 'versão 2', note.hash)
    const [first] = await board.listVersions(note.id)
    clock += 1000
    await board.restoreVersion(note.id, first!.id)
    clock += 1000

    await board.restoreVersion(note.id, first!.id)

    expect(meta.history.texts(note.id)).toEqual(['versão 1', 'versão 2'])
  })

  it('keeps at most the limit of versions, dropping the oldest', async () => {
    const { board, note } = await boardWithNote('texto 0')
    let hash: string | null = note.hash
    for (let i = 1; i <= 35; i++) {
      clock += 10 * MIN
      const result = await board.saveNoteText(note.id, `texto ${i}`, hash)
      hash = result.ok ? result.note.hash : null
    }

    const texts = meta.history.texts(note.id)
    expect(texts).toHaveLength(30)
    expect(texts[0]).toBe('texto 5')
    expect(texts.at(-1)).toBe('texto 34')
  })

  it('picks up where the history on disk stopped after reopening the app', async () => {
    const { board, note } = await boardWithNote()
    await board.saveNoteText(note.id, 'versão 2', note.hash)
    clock += 1000

    const reopened = createBoard(deps)
    const { notes } = await reopened.load()
    await reopened.saveNoteText(note.id, 'versão 3', notes[0]!.hash)

    // A última versão é de 1 s atrás: a regra do intervalo vale também depois de reabrir.
    expect(meta.history.texts(note.id)).toEqual(['versão 1'])
  })

  it('checking a task also keeps the previous text', async () => {
    const { board, note } = await boardWithNote('[ ] a')

    await board.toggleNoteCheck(note.id, 0, note.hash)

    expect(meta.history.texts(note.id)).toEqual(['[ ] a'])
  })

  it('renaming, moving, tagging or styling keeps no version', async () => {
    const { board, note } = await boardWithNote()
    await board.setNoteTitle(note.id, 'Outro')
    await board.moveNote(note.id, { x: 500, y: 500 })
    await board.setNoteTags(note.id, ['a'])
    await board.setNoteStyle(note.id, { color: 'azul' })

    expect(await board.listVersions(note.id)).toEqual([])
  })

  it('the history follows the note through the trash and back', async () => {
    const { board, note } = await boardWithNote()
    await board.saveNoteText(note.id, 'versão 2', note.hash)
    const { trashId } = await board.deleteNote(note.id)

    await board.restore(trashId)

    expect(meta.history.texts(note.id)).toEqual(['versão 1'])
  })

  it('emptying the trash erases the history of the notes in it, and only theirs', async () => {
    const { board, note } = await boardWithNote()
    const keep = await board.createNote({ position: { x: 900, y: 0 }, text: 'fica 1' })
    await board.saveNoteText(note.id, 'versão 2', note.hash)
    await board.saveNoteText(keep.id, 'fica 2', keep.hash)
    await board.deleteNote(note.id)

    await board.emptyTrash()

    expect(meta.history.texts(note.id)).toEqual([])
    expect(meta.history.texts(keep.id)).toEqual(['fica 1'])
  })

  it('an unknown note or version is an error', async () => {
    const { board, note } = await boardWithNote()

    await expect(board.listVersions('NOPE')).rejects.toThrow(/não encontrada/)
    await expect(board.readVersion(note.id, '2026-11-03T10-00-00-000Z_ab')).rejects.toThrow(
      /Versão não encontrada/
    )
    await expect(board.restoreVersion(note.id, '2026-11-03T10-00-00-000Z_ab')).rejects.toThrow(
      /Versão não encontrada/
    )
    expect(files.files.get(note.fileName)).toBe('versão 1')
  })

  it('a duplicate starts with no history of its own', async () => {
    const { board, note } = await boardWithNote()
    await board.saveNoteText(note.id, 'versão 2', note.hash)

    const copy = await board.duplicateNote(note.id)

    expect(await board.listVersions(copy.id)).toEqual([])
  })
})

describe('arrange modes (each click of "Organizar" is a different way)', () => {
  const top = BLOCK_FOOTPRINT.h

  async function blockWith(titles: string[]) {
    const board = createBoard(deps)
    await board.load()
    const block = await board.createBlock({ name: 'Casa', position: { x: 0, y: 0 } })
    const notes = []
    for (const title of titles) {
      clock += 60_000
      notes.push(await board.createNote({ categoryIds: [block.id], title }))
    }
    return { board, block, notes }
  }

  const spotsByTitle = (board: NoteBoard) =>
    Object.fromEntries(board.snapshot().notes.map((n) => [n.title, n.position]))

  it('column: one note under the other', async () => {
    const { board, block } = await blockWith(['A', 'B', 'C'])

    await board.arrangeBlock(block.id, 'column')

    expect(spotsByTitle(board)).toEqual({
      A: { x: 0, y: top },
      B: { x: 0, y: top + NOTE_FOOTPRINT.h },
      C: { x: 0, y: top + 2 * NOTE_FOOTPRINT.h }
    })
  })

  it('pairs: two columns', async () => {
    const { board, block } = await blockWith(['A', 'B', 'C'])

    await board.arrangeBlock(block.id, 'pairs')

    expect(spotsByTitle(board)).toEqual({
      A: { x: 0, y: top },
      B: { x: NOTE_FOOTPRINT.w, y: top },
      C: { x: 0, y: top + NOTE_FOOTPRINT.h }
    })
  })

  it('title: the grid in alphabetical order', async () => {
    const { board, block } = await blockWith(['banana', 'Abacate', 'cereja'])

    await board.arrangeBlock(block.id, 'title')

    expect(spotsByTitle(board)).toEqual({
      Abacate: { x: 0, y: top },
      banana: { x: NOTE_FOOTPRINT.w, y: top },
      cereja: { x: 2 * NOTE_FOOTPRINT.w, y: top }
    })
  })

  it('recent: the grid with the last edited first', async () => {
    const { board, block, notes } = await blockWith(['A', 'B', 'C'])
    clock += 60_000
    await board.saveNoteText(notes[0]!.id, 'editada agora', notes[0]!.hash)

    await board.arrangeBlock(block.id, 'recent')

    expect(spotsByTitle(board)).toEqual({
      A: { x: 0, y: top },
      C: { x: NOTE_FOOTPRINT.w, y: top },
      B: { x: 2 * NOTE_FOOTPRINT.w, y: top }
    })
  })

  it('no mode given is the grid, as before', async () => {
    const { board, block } = await blockWith(['A', 'B', 'C', 'D'])
    await board.arrangeBlock(block.id, 'column')

    await board.arrangeBlock(block.id)

    expect(spotsByTitle(board)).toEqual({
      A: { x: 0, y: top },
      B: { x: NOTE_FOOTPRINT.w, y: top },
      C: { x: 2 * NOTE_FOOTPRINT.w, y: top },
      D: { x: 0, y: top + NOTE_FOOTPRINT.h }
    })
  })

  it('going through every mode never leaves two cards overlapping, and undo gives the start back', async () => {
    const { board, block } = await blockWith(['d', 'b', 'a', 'c', 'e', 'f', 'g'])
    await board.createNote({ position: { x: 0, y: top + NOTE_FOOTPRINT.h }, title: 'solta' })
    const start = spotsByTitle(board)
    const undo = []

    for (const mode of ['grid', 'column', 'pairs', 'title', 'recent'] as const) {
      undo.push((await board.arrangeBlock(block.id, mode)).previous)
      const rects = board.snapshot().notes.map((n) => rectAt(n.position, NOTE_FOOTPRINT))
      rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)))
    }
    for (const previous of undo.reverse()) await board.placeNotes(previous)

    expect(spotsByTitle(board)).toEqual(start)
  })

  it('arranging the whole tab in a column puts each group, and the loose notes, in one column', async () => {
    const { board, block } = await blockWith(['A', 'B'])
    await board.createNote({ position: { x: 2000, y: 2000 }, title: 'solta 1' })
    await board.createNote({ position: { x: 2500, y: 2000 }, title: 'solta 2' })

    await board.arrangeAll('notes', 'column')

    const spots = spotsByTitle(board)
    expect(spots['A']).toEqual({ x: 0, y: top })
    expect(spots['B']).toEqual({ x: 0, y: top + NOTE_FOOTPRINT.h })
    expect(spots['solta 1']!.x).toBe(spots['solta 2']!.x)
    expect(spots['solta 1']!.x).toBeLessThan(block.position.x)
    expect(spots['solta 2']!.y).toBe(spots['solta 1']!.y + NOTE_FOOTPRINT.h)
  })

  it('arranging the whole tab by title sorts inside each block', async () => {
    const { board } = await blockWith(['zebra', 'abelha'])

    await board.arrangeAll('notes', 'title')

    expect(spotsByTitle(board)).toEqual({
      abelha: { x: 0, y: top },
      zebra: { x: NOTE_FOOTPRINT.w, y: top }
    })
  })

  it('an unknown mode is refused and nothing moves', async () => {
    const { board, block } = await blockWith(['A', 'B'])
    const before = spotsByTitle(board)

    await expect(board.arrangeBlock(block.id, 'espiral' as never)).rejects.toThrow(/desconhecido/)
    await expect(board.arrangeAll('notes', 'toString' as never)).rejects.toThrow(/desconhecido/)

    expect(spotsByTitle(board)).toEqual(before)
  })
})
