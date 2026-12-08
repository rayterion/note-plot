import { describe, expect, it } from 'vitest'
import {
  DETAIL_ZOOM,
  FAR_TITLE_MAX,
  FAR_TITLE_MIN,
  LABEL_SCREEN_PX,
  MAP_ZOOM,
  farTitlePx,
  isFarZoom,
  labelPx,
  zoomTier
} from './farScale'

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

describe('zoomTier', () => {
  it('detail from the detail zoom up', () => {
    expect(zoomTier(DETAIL_ZOOM)).toBe('detail')
    expect(zoomTier(1)).toBe('detail')
    expect(zoomTier(4)).toBe('detail')
  })

  it('far between the map zoom and the detail zoom', () => {
    expect(zoomTier(DETAIL_ZOOM - 0.01)).toBe('far')
    expect(zoomTier(MAP_ZOOM)).toBe('far')
  })

  it('map below the map zoom, where even the largest far title is unreadable', () => {
    expect(zoomTier(MAP_ZOOM - 0.01)).toBe('map')
    expect(zoomTier(0.05)).toBe('map')
    // O título de longe, no máximo, fica com menos de 9 px na tela abaixo do zoom de mapa.
    expect(FAR_TITLE_MAX * (MAP_ZOOM - 0.01)).toBeLessThan(9)
  })

  it('agrees with isFarZoom: far and map are both "far"', () => {
    for (const z of [0.05, 0.1, 0.2, 0.3, 0.39, 0.4, 1]) {
      expect(zoomTier(z) !== 'detail').toBe(isFarZoom(z))
    }
  })

  it('a broken zoom value counts as the farthest tier', () => {
    expect(zoomTier(0)).toBe('map')
    expect(zoomTier(Number.NaN)).toBe('map')
  })
})

describe('labelPx', () => {
  it('keeps a label at about the same size on screen, whatever the zoom', () => {
    for (const z of [0.05, 0.1, 0.2, 0.3]) {
      const onScreen = labelPx(z) * z
      expect(onScreen).toBeGreaterThan(LABEL_SCREEN_PX - 2)
      expect(onScreen).toBeLessThan(LABEL_SCREEN_PX + 2)
    }
  })

  it('never shrinks below the screen size (close up the label is just normal text)', () => {
    expect(labelPx(1)).toBe(LABEL_SCREEN_PX)
    expect(labelPx(3)).toBe(LABEL_SCREEN_PX)
  })

  it('moves in 2 px steps', () => {
    for (let z = 0.05; z < 1; z += 0.017) expect(labelPx(z) % 2).toBe(0)
  })

  it('a broken zoom value gives the size for the farthest zoom instead of NaN', () => {
    expect(labelPx(0)).toBe(labelPx(0.05))
    expect(Number.isFinite(labelPx(Number.NaN))).toBe(true)
  })
})
