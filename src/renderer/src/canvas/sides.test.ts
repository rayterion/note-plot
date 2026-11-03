import { describe, expect, it } from 'vitest'
import { facingSides, type Box } from './sides'

const box = (x: number, y: number, w = 200, h = 100): Box => ({ x, y, w, h })

describe('facingSides', () => {
  it('a note below its block: wire leaves the block bottom and enters the note top', () => {
    expect(facingSides(box(0, 0), box(0, 300))).toEqual({ source: 'bottom', target: 'top' })
  })

  it('a note above its block: wire goes up, instead of looping through the block', () => {
    expect(facingSides(box(0, 300), box(0, 0))).toEqual({ source: 'top', target: 'bottom' })
  })

  it('a note to the right: wire leaves the right side and enters the left side', () => {
    expect(facingSides(box(0, 0), box(600, 0))).toEqual({ source: 'right', target: 'left' })
  })

  it('a note to the left: wire leaves the left side and enters the right side', () => {
    expect(facingSides(box(600, 0), box(0, 0))).toEqual({ source: 'left', target: 'right' })
  })

  it('diagonal: uses the axis with the bigger gap between the boxes', () => {
    // 400 de vão na horizontal, 100 na vertical.
    expect(facingSides(box(0, 0), box(600, 200))).toEqual({ source: 'right', target: 'left' })
    // 50 de vão na horizontal, 300 na vertical.
    expect(facingSides(box(0, 0), box(250, 400))).toEqual({ source: 'bottom', target: 'top' })
  })

  it('uses the real sizes: a wide block next to a narrow note', () => {
    // Centros a 300 na horizontal, mas o bloco largo quase encosta: o vão é vertical.
    expect(facingSides(box(0, 0, 500, 60), box(300, 200, 200, 100))).toEqual({
      source: 'bottom',
      target: 'top'
    })
  })

  it('overlapping boxes still get a stable answer', () => {
    expect(facingSides(box(0, 0), box(10, 10))).toEqual({ source: 'bottom', target: 'top' })
    expect(facingSides(box(0, 0), box(0, 0))).toEqual({ source: 'bottom', target: 'top' })
  })

  it('is symmetric: swapping the ends swaps the sides', () => {
    const a = box(0, 0)
    const b = box(700, -350)
    const there = facingSides(a, b)
    const back = facingSides(b, a)
    expect(back).toEqual({ source: there.target, target: there.source })
  })
})
