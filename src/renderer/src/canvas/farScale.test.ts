import { describe, expect, it } from 'vitest'
import { DETAIL_ZOOM, FAR_TITLE_MAX, FAR_TITLE_MIN, farTitlePx, isFarZoom } from './farScale'

describe('far zoom', () => {
  it('is far below the detail zoom', () => {
    expect(isFarZoom(DETAIL_ZOOM)).toBe(false)
    expect(isFarZoom(DETAIL_ZOOM - 0.01)).toBe(true)
    expect(isFarZoom(1)).toBe(false)
  })
})

describe('farTitlePx', () => {
  it('grows as the zoom shrinks, so the title keeps about the same size on screen', () => {
    const a = farTitlePx(0.38)
    const b = farTitlePx(0.3)
    expect(b).toBeGreaterThan(a)
    // Na tela (tamanho × zoom) fica perto de 12 px enquanto cabe no cartão.
    expect(a * 0.38).toBeGreaterThan(10)
    expect(a * 0.38).toBeLessThan(14)
  })

  it('never exceeds what fits in the card, however far the zoom goes', () => {
    expect(farTitlePx(0.05)).toBe(FAR_TITLE_MAX)
    expect(farTitlePx(0.01)).toBe(FAR_TITLE_MAX)
  })

  it('never gets smaller than the normal title', () => {
    expect(farTitlePx(0.39)).toBeGreaterThanOrEqual(FAR_TITLE_MIN)
    expect(farTitlePx(2)).toBe(FAR_TITLE_MIN)
  })

  it('moves in 2 px steps (fewer style updates while zooming)', () => {
    for (let z = 0.05; z < 0.4; z += 0.013) expect(farTitlePx(z) % 2).toBe(0)
  })

  it('a broken zoom value gives the largest size instead of NaN', () => {
    expect(farTitlePx(0)).toBe(FAR_TITLE_MAX)
    expect(farTitlePx(Number.NaN)).toBe(FAR_TITLE_MAX)
  })
})
