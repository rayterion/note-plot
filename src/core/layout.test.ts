import { describe, expect, it } from 'vitest'
import {
  BLOCK_FOOTPRINT,
  NOTE_FOOTPRINT,
  distance,
  fillGrid,
  findFreeSpot,
  inboxAnchor,
  overlaps,
  rectAt,
  slotNearBlock,
  type Rect
} from './layout'
import type { Block } from './model'

const block: Block = { id: 'b1', name: 'Casa', position: { x: 100, y: 50 }, color: '#fc0' }
const note = (x: number, y: number): Rect => rectAt({ x, y }, NOTE_FOOTPRINT)

describe('overlaps', () => {
  it('detects intersecting rectangles', () => {
    expect(overlaps(note(0, 0), note(100, 100))).toBe(true)
  })

  it('touching edges do not overlap', () => {
    expect(overlaps(note(0, 0), note(NOTE_FOOTPRINT.w, 0))).toBe(false)
  })

  it('far rectangles do not overlap', () => {
    expect(overlaps(note(0, 0), note(1000, 1000))).toBe(false)
  })
})

describe('findFreeSpot', () => {
  it('keeps the desired spot when it is free', () => {
    expect(findFreeSpot({ x: 10, y: 20 }, [note(1000, 1000)])).toEqual({ x: 10, y: 20 })
  })

  it('moves away from an occupied spot without overlapping', () => {
    const occupied = [note(0, 0)]
    const spot = findFreeSpot({ x: 10, y: 10 }, occupied)
    expect(occupied.some((r) => overlaps(r, rectAt(spot, NOTE_FOOTPRINT)))).toBe(false)
  })

  it('stays close to where it was asked', () => {
    const spot = findFreeSpot({ x: 10, y: 10 }, [note(0, 0)])
    expect(distance(spot, { x: 10, y: 10 })).toBeLessThan(NOTE_FOOTPRINT.w + NOTE_FOOTPRINT.h)
  })

  it('finds room in a crowded area', () => {
    const occupied: Rect[] = []
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) occupied.push(note(i * 240, j * 180))
    const spot = findFreeSpot({ x: 480, y: 360 }, occupied)
    expect(occupied.some((r) => overlaps(r, rectAt(spot, NOTE_FOOTPRINT)))).toBe(false)
  })
})

describe('slotNearBlock', () => {
  const blockRect = rectAt(block.position, BLOCK_FOOTPRINT)

  it('places the first note just below the block', () => {
    const p = slotNearBlock(block, [blockRect])
    expect(p.x).toBe(block.position.x)
    expect(p.y).toBeGreaterThanOrEqual(block.position.y + BLOCK_FOOTPRINT.h)
  })

  it('skips occupied slots and never overlaps', () => {
    const occupied = [blockRect]
    for (let i = 0; i < 9; i++) {
      const p = slotNearBlock(block, occupied)
      expect(occupied.some((r) => overlaps(r, rectAt(p, NOTE_FOOTPRINT)))).toBe(false)
      occupied.push(rectAt(p, NOTE_FOOTPRINT))
    }
  })

  it('keeps the notes of a block close to it', () => {
    const occupied = [blockRect]
    for (let i = 0; i < 9; i++) {
      const p = slotNearBlock(block, occupied)
      expect(distance(p, block.position)).toBeLessThan(800)
      occupied.push(rectAt(p, NOTE_FOOTPRINT))
    }
  })
})

describe('fillGrid', () => {
  it('fills rows left to right, top to bottom, one card apart', () => {
    expect(fillGrid({ x: 0, y: 0 }, 4, [], 3)).toEqual([
      { x: 0, y: 0 },
      { x: NOTE_FOOTPRINT.w, y: 0 },
      { x: 2 * NOTE_FOOTPRINT.w, y: 0 },
      { x: 0, y: NOTE_FOOTPRINT.h }
    ])
  })

  it('skips cells that are taken, and never overlaps them or itself', () => {
    const taken = [note(NOTE_FOOTPRINT.w, 0)]
    const spots = fillGrid({ x: 0, y: 0 }, 6, taken, 3)

    expect(spots).toHaveLength(6)
    expect(spots).not.toContainEqual({ x: NOTE_FOOTPRINT.w, y: 0 })
    const rects = spots.map((p) => rectAt(p, NOTE_FOOTPRINT))
    for (const [i, r] of rects.entries()) {
      expect(taken.some((t) => overlaps(t, r))).toBe(false)
      expect(rects.some((o, j) => j !== i && overlaps(o, r))).toBe(false)
    }
  })

  it('does not change the list of taken cells it was given', () => {
    const taken = [note(0, 0)]
    fillGrid({ x: 0, y: 0 }, 3, taken, 3)
    expect(taken).toHaveLength(1)
  })

  it('returns nothing for no notes', () => {
    expect(fillGrid({ x: 0, y: 0 }, 0, [], 3)).toEqual([])
  })
})

describe('inboxAnchor', () => {
  it('is a fixed spot left of the origin', () => {
    expect(inboxAnchor().x).toBeLessThan(0)
  })
})
