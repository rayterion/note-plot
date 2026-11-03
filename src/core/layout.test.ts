import { describe, expect, it } from 'vitest'
import { inboxPosition, positionNearBlock } from './layout'

const block = { id: 'b1', name: 'Casa', position: { x: 100, y: 50 }, color: '#fc0' }

describe('positionNearBlock', () => {
  it('places the first note just below the block', () => {
    const p = positionNearBlock(block, 0)
    expect(p.x).toBe(block.position.x)
    expect(p.y).toBeGreaterThan(block.position.y)
  })

  it('gives distinct positions to successive notes', () => {
    const positions = Array.from({ length: 9 }, (_, i) => positionNearBlock(block, i))
    const keys = new Set(positions.map((p) => `${p.x},${p.y}`))
    expect(keys.size).toBe(9)
  })

  it('stays close to the block', () => {
    for (let i = 0; i < 12; i++) {
      const p = positionNearBlock(block, i)
      expect(Math.abs(p.x - block.position.x)).toBeLessThan(1000)
      expect(Math.abs(p.y - block.position.y)).toBeLessThan(1000)
    }
  })
})

describe('inboxPosition', () => {
  it('stacks orphan notes in a distinct column', () => {
    expect(inboxPosition(0)).not.toEqual(inboxPosition(1))
    expect(inboxPosition(0).x).toBe(inboxPosition(5).x)
  })
})
