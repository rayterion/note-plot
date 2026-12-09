import { describe, expect, it } from 'vitest'
import { LABEL_SCREEN_PX } from './farScale'
import {
  MAX_STACK,
  STACK_EM,
  estimateWidth,
  labelBox,
  stackLabels,
  type LabelCandidate
} from './labels'

const label = (id: string, x: number, y: number, priority = 1, text = 'Casa'): LabelCandidate => ({
  id,
  anchor: { x, y },
  text,
  priority
})

type Box = ReturnType<typeof labelBox>
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** As caixas como ficam na tela depois de empilhar (sem as escondidas). */
function placed(labels: LabelCandidate[], zoom: number) {
  const steps = stackLabels(labels, zoom)
  return labels.filter((l) => steps.get(l.id)! >= 0).map((l) => labelBox(l, zoom, steps.get(l.id)!))
}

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

  it('sits above its anchor by `lift` pixels, centered on it horizontally', () => {
    const box = labelBox({ ...label('a', 1000, 500), lift: 20 }, 0.1)
    expect(box.x + box.w / 2).toBeCloseTo(100)
    expect(box.y + box.h / 2).toBeCloseTo(30)
  })

  it('each stack step moves it up by STACK_EM of its font size', () => {
    const font = LABEL_SCREEN_PX * 1.15
    const base = labelBox({ ...label('a', 0, 0), font }, 0.1, 0)
    const up2 = labelBox({ ...label('a', 0, 0), font }, 0.1, 2)
    expect(base.y - up2.y).toBeCloseTo(2 * STACK_EM * font)
  })

  it('uses the given width and height when the caller measured them', () => {
    const box = labelBox({ ...label('a', 0, 0), width: 123, height: 45 }, 0.1)
    expect(box.w).toBe(123)
    expect(box.h).toBe(45)
  })

  it('the estimate is generous for bold text (a short estimate lets labels collide)', () => {
    expect(estimateWidth('Mitose', 16)).toBeGreaterThanOrEqual(6 * 16 * 0.62)
  })
})

describe('stackLabels', () => {
  it('labels far apart all stay where they are', () => {
    const steps = stackLabels([label('a', 0, 0), label('b', 5000, 0)], 0.1)
    expect([...steps.values()]).toEqual([0, 0])
  })

  it('two that would collide: the one with more notes stays, the other goes up a step', () => {
    const steps = stackLabels([label('few', 0, 0, 1), label('many', 100, 0, 9)], 0.1)
    expect(steps.get('many')).toBe(0)
    expect(steps.get('few')).toBe(1)
  })

  it('nothing is hidden and nothing overlaps, even with many blocks crowded together', () => {
    const crowd = Array.from({ length: 6 }, (_, i) =>
      label(`b${i}`, i * 60, i * 30, i, `Bloco ${i}`)
    )
    const boxes = placed(crowd, 0.05)
    expect(boxes).toHaveLength(6)
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i]!, boxes[j]!)).toBe(false)
    }
  })

  it('a label goes only as high as it needs (a free lower step is used first)', () => {
    // a no lugar; b sobe um degrau; c, mais longe, cabe no lugar dele.
    const steps = stackLabels(
      [label('a', 0, 0, 3), label('b', 40, 0, 2), label('c', 900, 0, 1)],
      0.1
    )
    expect(Object.fromEntries(steps)).toEqual({ a: 0, b: 1, c: 0 })
  })

  it('zooming in un-stacks them', () => {
    const labels = [label('a', 0, 0), label('b', 300, 0)]
    expect([...stackLabels(labels, 0.05).values()].sort()).toEqual([0, 1])
    expect([...stackLabels(labels, 0.5).values()]).toEqual([0, 0])
  })

  it('a tie is decided by id, so the same label always stays put', () => {
    const one = stackLabels([label('b', 0, 0), label('a', 50, 0)], 0.1)
    const two = stackLabels([label('a', 50, 0), label('b', 0, 0)], 0.1)
    expect(one.get('a')).toBe(0)
    expect(two.get('a')).toBe(0)
  })

  it('areas (higher priority) never move; block labels stack out of their way', () => {
    const area = { ...label('A', 0, 0, 1e9, 'Biologia'), scale: 2 }
    const steps = stackLabels([label('b', 0, 0, 5), area], 0.1)
    expect(steps.get('A')).toBe(0)
    expect(steps.get('b')).toBeGreaterThan(0)
  })

  it(`past ${MAX_STACK} steps a label is hidden (-1) instead of flying off`, () => {
    const pile = Array.from({ length: MAX_STACK + 3 }, (_, i) => label(`p${i}`, 0, 0, -i))
    const steps = stackLabels(pile, 0.1)
    expect([...steps.values()].filter((s) => s === -1).length).toBeGreaterThan(0)
    expect(Math.max(...steps.values())).toBeLessThanOrEqual(MAX_STACK)
  })

  it('uses the measuring function when given (real text widths)', () => {
    const wide = () => 2000
    const steps = stackLabels([label('a', 0, 0, 2), label('b', 3000, 0, 1)], 0.1, wide)
    // Com 2000 px de largura, os dois (300 px de distância na tela) se cobrem.
    expect(steps.get('b')).toBe(1)
  })

  it('nothing to place, nothing to stack', () => {
    expect(stackLabels([], 0.1).size).toBe(0)
  })
})
