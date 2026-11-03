import { describe, expect, it } from 'vitest'
import {
  ATTRACTION_RADIUS,
  BLOCK_FOOTPRINT,
  NOTE_FOOTPRINT,
  distance,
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

  it('keeps notes within the attraction radius', () => {
    const occupied = [blockRect]
    for (let i = 0; i < 9; i++) {
      const p = slotNearBlock(block, occupied)
      expect(distance(p, block.position)).toBeLessThan(ATTRACTION_RADIUS)
      occupied.push(rectAt(p, NOTE_FOOTPRINT))
    }
  })
})

describe('inboxAnchor', () => {
  it('is a fixed spot left of the origin', () => {
    expect(inboxAnchor().x).toBeLessThan(0)
  })
})
