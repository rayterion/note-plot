import { describe, expect, it } from 'vitest'
import {
  AREA_COLORS,
  AREA_HEADER,
  AREA_MIN,
  AREA_PADDING,
  areaAround,
  areaItemsOf,
  areaColumns,
  areaGridOrigin,
  centerOf,
  clampAreaRect,
  containsPoint,
  deepMembersOf,
  growAreas,
  growToFit,
  isHexColor,
  membersOf,
  type AreaItem
} from './areas'
import { NOTE_FOOTPRINT, type Rect } from './layout'
import type { Area } from './model'

const area = (id: string, rect: Rect, over: Partial<Area> = {}): Area => ({
  id,
  name: id,
  rect,
  color: '#8ec5ff',
  ...over
})
const note = (id: string, x: number, y: number): AreaItem => ({
  id,
  kind: 'note',
  rect: { x, y, ...NOTE_FOOTPRINT }
})
const inside = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h

describe('colors', () => {
  it('every preset is a valid hex color with a name', () => {
    expect(AREA_COLORS.length).toBeGreaterThanOrEqual(8)
    for (const c of AREA_COLORS) {
      expect(isHexColor(c.hex)).toBe(true)
      expect(c.name.length).toBeGreaterThan(0)
    }
  })

  it('presets are all different', () => {
    expect(new Set(AREA_COLORS.map((c) => c.hex)).size).toBe(AREA_COLORS.length)
  })

  it('accepts only #rrggbb', () => {
    expect(isHexColor('#A1b2C3')).toBe(true)
    expect(isHexColor('#abc')).toBe(false)
    expect(isHexColor('red')).toBe(false)
    expect(isHexColor('#12345g')).toBe(false)
    expect(isHexColor(42)).toBe(false)
    expect(isHexColor('#123456; background: url(x)')).toBe(false)
  })
})

describe('containsPoint', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 }

  it('includes the top-left edge and excludes the bottom-right edge', () => {
    expect(containsPoint(r, { x: 0, y: 0 })).toBe(true)
    expect(containsPoint(r, { x: 99.9, y: 49.9 })).toBe(true)
    expect(containsPoint(r, { x: 100, y: 10 })).toBe(false)
    expect(containsPoint(r, { x: 10, y: 50 })).toBe(false)
  })

  it('a point outside is outside', () => {
    expect(containsPoint(r, { x: -1, y: 10 })).toBe(false)
  })

  it('centerOf is the middle', () => {
    expect(centerOf({ x: 10, y: 20, w: 100, h: 40 })).toEqual({ x: 60, y: 40 })
  })
})

describe('membersOf', () => {
  const a = area('A', { x: 0, y: 0, w: 1000, h: 800 })

  it('a note belongs to the area that contains its center', () => {
    expect(membersOf(a, [note('in', 100, 100)])).toEqual(['in'])
  })

  it('a note hanging over the edge belongs if its center is inside', () => {
    // Centro em x = 900 + 120 = 1020: fora.
    expect(membersOf(a, [note('out', 900, 100)])).toEqual([])
    // Centro em x = 850 + 120 = 970: dentro, mesmo com a borda para fora.
    expect(membersOf(a, [note('edge', 850, 100)])).toEqual(['edge'])
  })

  it('blocks count like notes', () => {
    const block: AreaItem = { id: 'b', kind: 'block', rect: { x: 10, y: 10, w: 240, h: 100 } }
    expect(membersOf(a, [block])).toEqual(['b'])
  })

  it('a smaller area inside is a member; the area itself is not', () => {
    const inner: AreaItem = { id: 'I', kind: 'area', rect: { x: 100, y: 100, w: 400, h: 300 } }
    const self: AreaItem = { id: 'A', kind: 'area', rect: a.rect }
    expect(membersOf(a, [inner, self])).toEqual(['I'])
  })

  it('two areas of the same size never contain each other', () => {
    const twin: AreaItem = { id: 'T', kind: 'area', rect: { ...a.rect } }
    expect(membersOf(a, [twin])).toEqual([])
  })

  it('a bigger area is never a member of a smaller one', () => {
    const small = area('S', { x: 400, y: 300, w: 300, h: 200 })
    const big: AreaItem = { id: 'B', kind: 'area', rect: { x: 0, y: 0, w: 1100, h: 900 } }
    expect(membersOf(small, [big])).toEqual([])
  })
})

describe('growToFit', () => {
  const r = { x: 0, y: 0, w: 500, h: 400 }

  it('does not change a rect that already holds the item with room to spare', () => {
    expect(growToFit(r, { x: 100, y: 100, w: 100, h: 100 })).toEqual(r)
  })

  it('grows right and down to hold the item plus padding', () => {
    const grown = growToFit(r, { x: 400, y: 350, w: 240, h: 180 })
    expect(grown.x).toBe(0)
    expect(grown.y).toBe(0)
    expect(grown.x + grown.w).toBe(400 + 240 + AREA_PADDING)
    expect(grown.y + grown.h).toBe(350 + 180 + AREA_PADDING)
  })

  it('grows left and up, leaving room for the header on top', () => {
    const grown = growToFit(r, { x: -100, y: -50, w: 240, h: 180 })
    expect(grown.x).toBe(-100 - AREA_PADDING)
    expect(grown.y).toBe(-50 - AREA_HEADER)
    // A borda de baixo e a da direita ficam.
    expect(grown.x + grown.w).toBe(500)
    expect(grown.y + grown.h).toBe(400)
  })

  it('never shrinks', () => {
    const grown = growToFit(r, { x: 10, y: 10, w: 10, h: 10 })
    expect(grown.w).toBeGreaterThanOrEqual(r.w)
    expect(grown.h).toBeGreaterThanOrEqual(r.h)
  })
})

describe('growAreas', () => {
  it('grows the area whose inside the dropped card center fell in', () => {
    const a = area('A', { x: 0, y: 0, w: 500, h: 400 })
    const card = { x: 300, y: 250, ...NOTE_FOOTPRINT }
    const changed = growAreas([a], [card])
    expect(changed).toHaveLength(1)
    expect(inside(changed[0]!.rect, card)).toBe(true)
  })

  it('does not touch areas that already hold the card, or that do not contain its center', () => {
    const roomy = area('R', { x: 0, y: 0, w: 2000, h: 2000 })
    const far = area('F', { x: 5000, y: 5000, w: 400, h: 300 })
    expect(growAreas([roomy, far], [{ x: 100, y: 100, ...NOTE_FOOTPRINT }])).toEqual([])
  })

  it('a nested area that grows past its parent makes the parent grow too', () => {
    const outer = area('O', { x: 0, y: 0, w: 800, h: 600 })
    const inner = area('I', { x: 300, y: 200, w: 450, h: 350 })
    const card = { x: 600, y: 450, ...NOTE_FOOTPRINT }
    const changed = growAreas([outer, inner], [card])
    const byId = new Map(changed.map((c) => [c.id, c]))
    expect(inside(byId.get('I')!.rect, card)).toBe(true)
    expect(inside(byId.get('O')!.rect, byId.get('I')!.rect)).toBe(true)
  })

  it('several cards at once', () => {
    const a = area('A', { x: 0, y: 0, w: 500, h: 400 })
    const cards = [
      { x: 350, y: 50, ...NOTE_FOOTPRINT },
      { x: 50, y: 300, ...NOTE_FOOTPRINT }
    ]
    const [grown] = growAreas([a], cards)
    for (const c of cards) expect(inside(grown!.rect, c)).toBe(true)
  })

  it('keeps every other field of the area', () => {
    const a = area('A', { x: 0, y: 0, w: 500, h: 400 }, { name: 'Bio', collapsed: true })
    const [grown] = growAreas([a], [{ x: 300, y: 250, ...NOTE_FOOTPRINT }])
    expect(grown).toMatchObject({ id: 'A', name: 'Bio', collapsed: true, color: a.color })
  })
})

describe('areaAround', () => {
  it('wraps the rects with padding and room for the header', () => {
    const rects = [
      { x: 100, y: 100, ...NOTE_FOOTPRINT },
      { x: 600, y: 400, ...NOTE_FOOTPRINT }
    ]
    const r = areaAround(rects)!
    for (const c of rects) expect(inside(r, c)).toBe(true)
    expect(r.x).toBe(100 - AREA_PADDING)
    expect(r.y).toBe(100 - AREA_HEADER)
  })

  it('is at least the minimum size, centered on what it wraps', () => {
    const one = { x: 0, y: 0, w: 10, h: 10 }
    const r = areaAround([one])!
    expect(r.w).toBeGreaterThanOrEqual(AREA_MIN.w)
    expect(r.h).toBeGreaterThanOrEqual(AREA_MIN.h)
    expect(inside(r, one)).toBe(true)
  })

  it('nothing to wrap gives null', () => {
    expect(areaAround([])).toBeNull()
  })
})

describe('clampAreaRect', () => {
  const members = [{ x: 100, y: 100, ...NOTE_FOOTPRINT }]

  it('a resize that keeps the members inside goes through', () => {
    const requested = { x: 0, y: 0, w: 900, h: 700 }
    expect(clampAreaRect(requested, members)).toEqual(requested)
  })

  it('cannot shrink past a member: the edge stops at the member plus padding', () => {
    const r = clampAreaRect({ x: 0, y: 0, w: 200, h: 700 }, members)
    expect(r.x + r.w).toBe(100 + NOTE_FOOTPRINT.w + AREA_PADDING)
    expect(inside(r, members[0]!)).toBe(true)
  })

  it('cannot move an edge over a member from the left or the top', () => {
    const r = clampAreaRect({ x: 200, y: 200, w: 700, h: 700 }, members)
    expect(r.x).toBe(100 - AREA_PADDING)
    expect(r.y).toBe(100 - AREA_HEADER)
  })

  it('never gets smaller than the minimum size, even when empty', () => {
    const r = clampAreaRect({ x: 0, y: 0, w: 10, h: 10 }, [])
    expect(r.w).toBe(AREA_MIN.w)
    expect(r.h).toBe(AREA_MIN.h)
  })

  it('rejects broken numbers by falling back to the minimum', () => {
    const r = clampAreaRect({ x: 0, y: 0, w: Number.NaN, h: -5 }, [])
    expect(r).toEqual({ x: 0, y: 0, w: AREA_MIN.w, h: AREA_MIN.h })
  })
})

describe('area grid', () => {
  it('starts below the header, inside the padding', () => {
    expect(areaGridOrigin({ x: 10, y: 20, w: 900, h: 600 })).toEqual({
      x: 10 + AREA_PADDING,
      y: 20 + AREA_HEADER
    })
  })

  it('as many columns as fit in the width, at least one', () => {
    const w = AREA_PADDING * 2 + NOTE_FOOTPRINT.w * 3
    expect(areaColumns({ x: 0, y: 0, w, h: 500 })).toBe(3)
    expect(areaColumns({ x: 0, y: 0, w: w - 1, h: 500 })).toBe(2)
    expect(areaColumns({ x: 0, y: 0, w: 50, h: 500 })).toBe(1)
  })
})

describe('areaItemsOf', () => {
  const board = {
    notes: [
      { id: 'n', position: { x: 0, y: 0 }, space: 'notes' as const },
      { id: 's', position: { x: 0, y: 0 }, space: 'study' as const }
    ],
    blocks: [
      { id: 'b', position: { x: 10, y: 10 } },
      { id: 'bs', position: { x: 10, y: 10 }, space: 'study' as const }
    ],
    areas: [
      area('A', { x: 0, y: 0, w: 900, h: 900 }),
      area('As', { x: 0, y: 0, w: 900, h: 900 }, { space: 'study' })
    ]
  }

  it('gives notes, blocks and areas of one space with their footprints', () => {
    const items = areaItemsOf(board, 'notes')
    expect(items.map((i) => [i.id, i.kind])).toEqual([
      ['n', 'note'],
      ['b', 'block'],
      ['A', 'area']
    ])
    expect(items[0]!.rect).toEqual({ x: 0, y: 0, ...NOTE_FOOTPRINT })
  })

  it('things without a space count as Notas', () => {
    expect(areaItemsOf(board, 'study').map((i) => i.id)).toEqual(['s', 'bs', 'As'])
  })
})

describe('deepMembersOf', () => {
  it('goes down nested areas, even the part of them that sticks out', () => {
    const outer = area('O', { x: 0, y: 0, w: 1000, h: 1000 })
    const items: AreaItem[] = [
      { id: 'I', kind: 'area', rect: { x: 600, y: 600, w: 600, h: 600 } },
      note('deep', 950, 1000),
      note('top', 100, 100),
      note('out', 3000, 3000)
    ]
    expect(
      deepMembersOf(outer, items)
        .map((i) => i.id)
        .sort()
    ).toEqual(['I', 'deep', 'top'])
  })

  it('an empty area has no members', () => {
    expect(deepMembersOf(area('E', { x: 0, y: 0, w: 400, h: 300 }), [note('x', 5000, 0)])).toEqual(
      []
    )
  })
})
