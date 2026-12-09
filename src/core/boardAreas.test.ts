import { beforeEach, describe, expect, it } from 'vitest'
import { AREA_COLORS, AREA_HEADER, AREA_MIN, AREA_PADDING } from './areas'
import { createBoard, trashItemOf, type BoardDeps, type NoteBoard } from './board'
import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT, type Rect } from './layout'
import type { Area } from './model'
import { MemoryNoteRepository, memoryMetadata } from './testing/memory'

let files: MemoryNoteRepository
let meta: ReturnType<typeof memoryMetadata>
let deps: BoardDeps

beforeEach(() => {
  files = new MemoryNoteRepository()
  meta = memoryMetadata()
  let n = 0
  deps = {
    notes: files,
    meta,
    newId: () => `ID${String(++n).padStart(3, '0')}`,
    now: () => new Date('2026-12-08T10:00:00.000Z')
  }
})

/** Área aninhada: nasce longe (uma área nova nunca nasce em cima de outra) e é arrastada para dentro. */
async function nested(board: NoteBoard, rect: Rect): Promise<Area> {
  const inner = await make(board, { rect: { ...rect, x: 50_000, y: 50_000 } })
  const moved = await board.moveArea(inner.id, { x: rect.x, y: rect.y })
  return moved.areas[0]!
}

/** A área criada (o board também devolve os cartões que ela afastou). */
const make = async (
  board: NoteBoard,
  input: Parameters<NoteBoard['createArea']>[0]
): Promise<Area> => (await board.createArea(input)).area

async function loaded(): Promise<NoteBoard> {
  const board = createBoard(deps)
  await board.load()
  return board
}

const noteRect = (p: { x: number; y: number }): Rect => ({ ...p, ...NOTE_FOOTPRINT })
const inside = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h

describe('creating areas', () => {
  it('a new area is saved in its own file and comes in the snapshot', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 800, h: 600 } })

    expect(area).toMatchObject({ name: 'Nova área', space: 'notes', rect: { w: 800, h: 600 } })
    expect(meta.areas.items.get(area.id)).toEqual(area)
    expect(board.snapshot().areas).toEqual([area])
  })

  it('each new area gets the next preset color', async () => {
    const board = await loaded()
    const a = await make(board, { rect: { x: 0, y: 0, w: 400, h: 300 } })
    const b = await make(board, { rect: { x: 2000, y: 0, w: 400, h: 300 } })

    expect(a.color).toBe(AREA_COLORS[0]!.hex)
    expect(b.color).toBe(AREA_COLORS[1]!.hex)
  })

  it('takes the name, color and space it is given', async () => {
    const board = await loaded()
    const area = await make(board, {
      name: '  Biologia ',
      color: '#123456',
      space: 'study',
      rect: { x: 0, y: 0, w: 400, h: 300 }
    })
    expect(area).toMatchObject({ name: 'Biologia', color: '#123456', space: 'study' })
  })

  it('"group into area" wraps the given notes and blocks', async () => {
    const board = await loaded()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 600, y: 400 } })
    const block = await board.createBlock({ name: 'Casa', position: { x: 300, y: -300 } })

    const area = await make(board, { around: [a.id, b.id, block.id] })

    expect(inside(area.rect, noteRect(a.position))).toBe(true)
    expect(inside(area.rect, noteRect(b.position))).toBe(true)
    expect(inside(area.rect, { ...block.position, ...BLOCK_FOOTPRINT })).toBe(true)
  })

  it('refuses a bad color, an empty group, or nothing to place it', async () => {
    const board = await loaded()
    await expect(
      make(board, { color: 'red', rect: { x: 0, y: 0, w: 400, h: 300 } })
    ).rejects.toThrow(/Cor/)
    await expect(make(board, { around: [] })).rejects.toThrow()
    await expect(make(board, {})).rejects.toThrow()
    expect(meta.areas.items.size).toBe(0)
  })

  it('a tiny rect becomes the minimum size', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 5, h: 5 } })
    expect(area.rect).toMatchObject({ w: AREA_MIN.w, h: AREA_MIN.h })
  })
})

describe('loading areas', () => {
  it('reads areas from the folder; old files without space count as Notas', async () => {
    await meta.areas.write({
      id: 'A1',
      name: 'Bio',
      rect: { x: 0, y: 0, w: 400, h: 300 },
      color: '#7fb4ec'
    })
    const board = await loaded()
    expect(board.snapshot().areas).toEqual([
      {
        id: 'A1',
        name: 'Bio',
        rect: { x: 0, y: 0, w: 400, h: 300 },
        color: '#7fb4ec',
        space: 'notes'
      }
    ])
  })

  it('reload notices an area changed from outside', async () => {
    const board = await loaded()
    await meta.areas.write({
      id: 'A1',
      name: 'Bio',
      rect: { x: 0, y: 0, w: 400, h: 300 },
      color: '#7fb4ec'
    })

    const { changed, snapshot } = await board.reload()

    expect(changed).toBe(true)
    expect(snapshot.areas).toHaveLength(1)
  })
})

describe('updateArea', () => {
  it('renames, recolors and collapses', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 400, h: 300 } })

    const updated = await board.updateArea(area.id, {
      name: 'Química',
      color: '#abcdef',
      collapsed: true
    })

    expect(updated).toMatchObject({ name: 'Química', color: '#abcdef', collapsed: true })
    expect(meta.areas.items.get(area.id)).toEqual(updated)
  })

  it('an empty name keeps the old one; a bad color is refused', async () => {
    const board = await loaded()
    const area = await make(board, { name: 'Bio', rect: { x: 0, y: 0, w: 400, h: 300 } })

    expect((await board.updateArea(area.id, { name: '   ' })).name).toBe('Bio')
    await expect(board.updateArea(area.id, { color: 'url(x)' })).rejects.toThrow(/Cor/)
  })

  it('resizing never leaves a member outside', async () => {
    const board = await loaded()
    // A área primeiro: uma área nova nunca nasce em cima de cartões.
    const area = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 800 } })
    const note = await board.createNote({ position: { x: 300, y: 200 } })

    const shrunk = await board.updateArea(area.id, { rect: { x: 0, y: 0, w: 350, h: 300 } })

    expect(inside(shrunk.rect, noteRect(note.position))).toBe(true)
    expect(shrunk.rect.x + shrunk.rect.w).toBe(300 + NOTE_FOOTPRINT.w + AREA_PADDING)
  })

  it('an unknown area is an error', async () => {
    const board = await loaded()
    await expect(board.updateArea('nada', { name: 'x' })).rejects.toThrow(/Área/)
  })
})

describe('moveArea', () => {
  it('moves the notes and blocks inside it, keeping their arrangement', async () => {
    const board = await loaded()
    // A área primeiro: uma área nova nunca nasce em cima de cartões.
    const area = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 800 } })
    const a = await board.createNote({ position: { x: 100, y: 100 } })
    const block = await board.createBlock({ name: 'Casa', position: { x: 500, y: 100 } })
    const out = await board.createNote({ position: { x: 3000, y: 3000 } })

    const result = await board.moveArea(area.id, { x: 200, y: -100 })

    expect(result.areas.find((x) => x.id === area.id)?.rect).toMatchObject({ x: 200, y: -100 })
    expect(result.notes.map((n) => [n.id, n.position])).toEqual([[a.id, { x: 300, y: 0 }]])
    expect(result.blocks.map((b) => [b.id, b.position])).toEqual([[block.id, { x: 700, y: 0 }]])
    expect(meta.notes.items.get(out.id)?.position).toEqual(out.position)
    expect(meta.notes.items.get(a.id)?.position).toEqual({ x: 300, y: 0 })
  })

  it("does not drag a block's notes that are outside the area", async () => {
    const board = await loaded()
    // A área primeiro: uma área nova nunca nasce em cima de cartões.
    const area = await make(board, { rect: { x: 0, y: 0, w: 600, h: 400 } })
    const block = await board.createBlock({ name: 'Casa', position: { x: 100, y: 100 } })
    const farNote = await board.createNote({
      position: { x: 4000, y: 100 },
      categoryIds: [block.id]
    })

    const result = await board.moveArea(area.id, { x: 0, y: 500 })

    expect(result.notes.map((n) => n.id)).not.toContain(farNote.id)
    expect(meta.notes.items.get(farNote.id)?.position).toEqual(farNote.position)
  })

  it('moves a nested area and everything in it, even the part that sticks out of the outer one', async () => {
    const board = await loaded()
    const outer = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 1000 } })
    const inner = await nested(board, { x: 600, y: 600, w: 600, h: 600 })
    // Centro em (1070, 1090): dentro da interna, fora da externa.
    const deep = await board.createNote({ position: { x: 950, y: 1000 } })

    const result = await board.moveArea(outer.id, { x: 100, y: 0 })

    const moved = new Map(result.areas.map((a) => [a.id, a.rect]))
    expect(moved.get(inner.id)).toMatchObject({ x: 700, y: 600 })
    expect(result.notes.find((n) => n.id === deep.id)?.position).toEqual({ x: 1050, y: 1000 })
  })

  it('areas of the other tab are not touched', async () => {
    const board = await loaded()
    const study = await board.createNote({ position: { x: 100, y: 100 }, space: 'study' })
    const area = await make(board, { rect: { x: 0, y: 0, w: 800, h: 600 } })

    const result = await board.moveArea(area.id, { x: 500, y: 0 })

    expect(result.notes.map((n) => n.id)).not.toContain(study.id)
  })
})

describe('growAreas (a card dropped inside makes the area grow)', () => {
  it('grows an area so that a note dropped near its edge fits', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 600, h: 400 } })
    const note = await board.moveNote(
      (await board.createNote({ position: { x: 5000, y: 0 } })).id,
      {
        x: 450,
        y: 250
      }
    )

    const grown = await board.growAreas([note.id])

    expect(grown).toHaveLength(1)
    expect(inside(grown[0]!.rect, noteRect(note.position))).toBe(true)
    expect(meta.areas.items.get(area.id)?.rect).toEqual(grown[0]!.rect)
  })

  it('nothing to grow gives an empty list and writes nothing', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 2000, h: 2000 } })
    const note = await board.createNote({ position: { x: 100, y: 100 } })
    const before = meta.areas.items.get(area.id)

    expect(await board.growAreas([note.id, 'sumiu'])).toEqual([])
    expect(meta.areas.items.get(area.id)).toBe(before)
  })
})

describe('arrangeArea', () => {
  it('puts the notes inside in a grid below the header and returns where they were', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 1000 } })
    const a = await board.createNote({ position: { x: 700, y: 700 } })
    const b = await board.createNote({ position: { x: 300, y: 500 } })

    const { notes, previous } = await board.arrangeArea(area.id)

    const spots = notes.map((n) => n.position)
    expect(spots).toContainEqual({ x: AREA_PADDING, y: AREA_HEADER })
    for (const p of spots) expect(inside(board.snapshot().areas[0]!.rect, noteRect(p))).toBe(true)
    expect(previous).toEqual(
      expect.arrayContaining([
        { id: a.id, position: a.position },
        { id: b.id, position: b.position }
      ])
    )
  })

  it('leaves blocks where they are and does not put notes on top of them', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 1000 } })
    const block = await board.createBlock({
      name: 'Casa',
      position: { x: AREA_PADDING, y: AREA_HEADER }
    })
    await board.createNote({ position: { x: 600, y: 600 } })

    const { notes } = await board.arrangeArea(area.id)

    expect(board.snapshot().blocks[0]!.position).toEqual(block.position)
    const blockRect = { ...block.position, ...BLOCK_FOOTPRINT }
    for (const n of notes) {
      const r = noteRect(n.position)
      const overlap =
        r.x < blockRect.x + blockRect.w &&
        blockRect.x < r.x + r.w &&
        r.y < blockRect.y + blockRect.h &&
        blockRect.y < r.y + r.h
      expect(overlap).toBe(false)
    }
  })

  it('grows the area when the notes do not fit', async () => {
    const board = await loaded()
    // Uma coluna só cabe nesta largura: quatro notas pedem mais altura do que a área tem.
    const area = await make(board, { rect: { x: 0, y: 0, w: 500, h: 500 } })
    for (const position of [
      { x: 0, y: 0 },
      { x: 250, y: 0 },
      { x: 0, y: 200 },
      { x: 250, y: 200 }
    ]) {
      await board.createNote({ position })
    }
    expect(board.areaNoteIds(area.id)).toHaveLength(4)

    const { notes } = await board.arrangeArea(area.id)

    const rect = board.snapshot().areas[0]!.rect
    for (const n of board.snapshot().notes) expect(inside(rect, noteRect(n.position))).toBe(true)
    expect(notes.length).toBeGreaterThan(0)
  })

  it('an area that already holds the grid is not rewritten', async () => {
    const board = await loaded()
    const area = await make(board, { rect: { x: 0, y: 0, w: 1000, h: 1000 } })
    await board.createNote({ position: { x: 600, y: 600 } })
    const before = meta.areas.items.get(area.id)

    const { areas } = await board.arrangeArea(area.id)

    expect(areas).toEqual([])
    expect(meta.areas.items.get(area.id)).toBe(before)
  })

  it('notes inside a nested area are left to that area', async () => {
    const board = await loaded()
    const outer = await make(board, { rect: { x: 0, y: 0, w: 2000, h: 2000 } })
    await nested(board, { x: 1000, y: 1000, w: 800, h: 800 })
    const inside = await board.createNote({ position: { x: 1300, y: 1300 } })
    await board.createNote({ position: { x: 300, y: 300 } })

    const { notes } = await board.arrangeArea(outer.id)

    expect(notes.map((n) => n.id)).not.toContain(inside.id)
  })
})

describe('deleting an area', () => {
  it('goes to the trash; the notes inside stay where they are', async () => {
    const board = await loaded()
    // A área primeiro: uma área nova nunca nasce em cima de cartões.
    const area = await make(board, { name: 'Bio', rect: { x: 0, y: 0, w: 800, h: 600 } })
    const note = await board.createNote({ position: { x: 100, y: 100 } })

    const { trashId } = await board.deleteArea(area.id)

    expect(board.snapshot().areas).toEqual([])
    expect(meta.areas.items.size).toBe(0)
    expect(board.snapshot().notes[0]!.position).toEqual(note.position)
    const items = await board.listTrash()
    expect(items).toEqual([
      expect.objectContaining({ id: trashId, kind: 'area', title: 'Bio', noteCount: 0 })
    ])
  })

  it('undo brings the area back exactly', async () => {
    const board = await loaded()
    const area = await make(board, { name: 'Bio', rect: { x: 0, y: 0, w: 800, h: 600 } })
    const { trashId } = await board.deleteArea(area.id)

    const snapshot = await board.restore(trashId)

    expect(snapshot.areas).toEqual([area])
    expect(meta.areas.items.get(area.id)).toEqual(area)
  })

  it('the trash item of an area', () => {
    const area: Area = {
      id: 'A',
      name: 'Bio',
      rect: { x: 0, y: 0, w: 1, h: 1 },
      color: '#000000',
      space: 'study'
    }
    expect(trashItemOf({ id: 'T', deletedAt: 'd', kind: 'area', area })).toEqual({
      id: 'T',
      deletedAt: 'd',
      kind: 'area',
      title: 'Bio',
      space: 'study',
      noteCount: 0
    })
  })
})

describe('areaMembers', () => {
  it('lists the notes inside an area, including the ones in nested areas', async () => {
    const board = await loaded()
    const outer = await make(board, { rect: { x: 0, y: 0, w: 2000, h: 2000 } })
    await nested(board, { x: 1000, y: 1000, w: 800, h: 800 })
    const a = await board.createNote({ position: { x: 100, y: 100 } })
    const b = await board.createNote({ position: { x: 1200, y: 1200 } })
    await board.createNote({ position: { x: 5000, y: 5000 } })

    expect(board.areaNoteIds(outer.id).sort()).toEqual([a.id, b.id].sort())
  })
})

describe('where a new area is born', () => {
  it('"Nova área" goes to the nearest empty place: no card ends up inside it', async () => {
    const board = await loaded()
    const note = await board.createNote({ position: { x: 100, y: 100 } })
    const block = await board.createBlock({ name: 'Casa', position: { x: 500, y: 100 } })

    const { area, notes, blocks } = await board.createArea({ rect: { x: 0, y: 0, w: 800, h: 500 } })

    expect(board.areaNoteIds(area.id)).toEqual([])
    const r = area.rect
    const clear = (x: Rect) =>
      x.x + x.w <= r.x || r.x + r.w <= x.x || x.y + x.h <= r.y || r.y + r.h <= x.y
    expect(clear(noteRect(note.position))).toBe(true)
    expect(clear({ ...block.position, ...BLOCK_FOOTPRINT })).toBe(true)
    // Ninguém foi mexido para abrir espaço: quem muda de lugar é a área.
    expect(notes).toEqual([])
    expect(blocks).toEqual([])
    expect(area.rect).toMatchObject({ w: 800, h: 500 })
  })

  it('stays exactly where asked when the place is empty', async () => {
    const board = await loaded()
    await board.createNote({ position: { x: 5000, y: 5000 } })
    const area = await make(board, { rect: { x: 0, y: 0, w: 800, h: 500 } })
    expect(area.rect).toEqual({ x: 0, y: 0, w: 800, h: 500 })
  })

  it('does not land on another area either', async () => {
    const board = await loaded()
    const first = await make(board, { rect: { x: 0, y: 0, w: 800, h: 500 } })
    const second = await make(board, { rect: { x: 100, y: 100, w: 800, h: 500 } })
    const a = first.rect
    const b = second.rect
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
  })

  it('cards of the other tab do not get in the way', async () => {
    const board = await loaded()
    await board.createNote({ position: { x: 100, y: 100 }, space: 'study' })
    const area = await make(board, { rect: { x: 0, y: 0, w: 800, h: 500 } })
    expect(area.rect).toMatchObject({ x: 0, y: 0 })
  })

  it('"Agrupar" wraps exactly the selection: other cards that would fall inside are moved out', async () => {
    const board = await loaded()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    const b = await board.createNote({ position: { x: 600, y: 400 } })
    const intruder = await board.createNote({ position: { x: 300, y: 200 } })
    const block = await board.createBlock({ name: 'Casa', position: { x: 300, y: -20 } })

    const { area, notes, blocks } = await board.createArea({ around: [a.id, b.id] })

    expect(board.areaNoteIds(area.id).sort()).toEqual([a.id, b.id].sort())
    expect(notes.map((n) => n.id)).toEqual([intruder.id])
    expect(blocks.map((x) => x.id)).toEqual([block.id])
    // Foram para fora da área, sem encostar nela, e ficaram gravados lá.
    const moved = noteRect(notes[0]!.position)
    const r = area.rect
    expect(
      moved.x + moved.w <= r.x ||
        r.x + r.w <= moved.x ||
        moved.y + moved.h <= r.y ||
        r.y + r.h <= moved.y
    ).toBe(true)
    expect(meta.notes.items.get(intruder.id)?.position).toEqual(notes[0]!.position)
  })

  it('grouping with nothing else inside moves nothing', async () => {
    const board = await loaded()
    const a = await board.createNote({ position: { x: 0, y: 0 } })
    await board.createNote({ position: { x: 3000, y: 0 } })
    const { notes, blocks } = await board.createArea({ around: [a.id] })
    expect(notes).toEqual([])
    expect(blocks).toEqual([])
  })
})
