import { describe, expect, it } from 'vitest'
import { hiddenLabels, labelBox, type LabelCandidate } from './labels'
import { LABEL_SCREEN_PX } from './farScale'

const label = (id: string, x: number, y: number, priority = 1, text = 'Casa'): LabelCandidate => ({
  id,
  anchor: { x, y },
  text,
  priority
})

describe('labelBox', () => {
  it('has the same size on screen whatever the zoom', () => {
    const a = labelBox(label('a', 0, 0), 0.1)
    const b = labelBox(label('a', 0, 0), 0.3)
    expect(a.w).toBe(b.w)
    expect(a.h).toBe(b.h)
    expect(a.h).toBeGreaterThan(LABEL_SCREEN_PX)
  })

  it('grows with the text and with the scale', () => {
    const short = labelBox(label('a', 0, 0, 1, 'Ab'), 0.1)
    const long = labelBox(label('a', 0, 0, 1, 'Abcdefghij'), 0.1)
    expect(long.w).toBeGreaterThan(short.w)
    const big = labelBox({ ...label('a', 0, 0), scale: 2 }, 0.1)
    expect(big.h).toBeGreaterThan(labelBox(label('a', 0, 0), 0.1).h)
  })

  it('is centered on the anchor, in screen pixels', () => {
    const box = labelBox(label('a', 1000, 500), 0.1)
    expect(box.x + box.w / 2).toBeCloseTo(100)
    expect(box.y + box.h / 2).toBeCloseTo(50)
  })
})

describe('hiddenLabels', () => {
  it('labels far apart are all shown', () => {
    expect(hiddenLabels([label('a', 0, 0), label('b', 5000, 0)], 0.1).size).toBe(0)
  })

  it('when two collide, the one with more notes wins', () => {
    const hidden = hiddenLabels([label('few', 0, 0, 1), label('many', 100, 0, 9)], 0.1)
    expect([...hidden]).toEqual(['few'])
  })

  it('zooming in separates them again', () => {
    const labels = [label('a', 0, 0), label('b', 300, 0)]
    expect(hiddenLabels(labels, 0.05).size).toBe(1)
    expect(hiddenLabels(labels, 0.5).size).toBe(0)
  })

  it('a tie is decided by id, so the same label always wins', () => {
    const one = hiddenLabels([label('b', 0, 0), label('a', 50, 0)], 0.1)
    const two = hiddenLabels([label('a', 50, 0), label('b', 0, 0)], 0.1)
    expect([...one]).toEqual(['b'])
    expect([...two]).toEqual(['b'])
  })

  it('a hidden label does not hide others (only shown ones take room)', () => {
    // a ganha de b; b sairia de cima de c, mas b está escondido, então c aparece.
    const labels = [label('a', 0, 0, 3), label('b', 400, 0, 2), label('c', 800, 0, 1)]
    expect([...hiddenLabels(labels, 0.1)]).toEqual(['b'])
  })

  it('nothing to place, nothing hidden', () => {
    expect(hiddenLabels([], 0.1).size).toBe(0)
  })
})
