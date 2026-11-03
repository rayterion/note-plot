import { describe, expect, it } from 'vitest'
import { dot, normalize } from './vector'

describe('vector', () => {
  it('dot product', () => {
    expect(dot([1, 2, 3], [4, 5, 6])).toBe(32)
  })

  it('normalize makes unit length', () => {
    const v = normalize([3, 4])
    expect(v[0]).toBeCloseTo(0.6)
    expect(v[1]).toBeCloseTo(0.8)
  })

  it('normalize keeps the zero vector', () => {
    expect(normalize([0, 0])).toEqual([0, 0])
  })
})
