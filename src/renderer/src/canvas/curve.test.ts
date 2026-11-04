import { describe, expect, it } from 'vitest'
import { curveMiddle, removeButtonSpot } from './curve'

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6)

describe('curveMiddle', () => {
  it('straight vertical wire: middle halfway, normal pointing sideways', () => {
    const m = curveMiddle({ x: 0, y: 0 }, 'bottom', { x: 0, y: 200 }, 'top')
    close(m.x, 0)
    close(m.y, 100)
    close(Math.abs(m.normal.x), 1)
    close(m.normal.y, 0)
  })

  it('straight horizontal wire: normal pointing up or down', () => {
    const m = curveMiddle({ x: 0, y: 0 }, 'right', { x: 300, y: 0 }, 'left')
    close(m.x, 150)
    close(m.y, 0)
    close(m.normal.x, 0)
    close(Math.abs(m.normal.y), 1)
  })

  it('diagonal wire: the normal is perpendicular to the curve where it is drawn', () => {
    const from = { x: 0, y: 0 }
    const to = { x: 400, y: 300 }
    const m = curveMiddle(from, 'bottom', to, 'top')
    // Mesma conta do React Flow: pontos de controle a meio caminho na vertical.
    const c1 = { x: 0, y: 150 }
    const c2 = { x: 400, y: 150 }
    const tangent = { x: to.x + c2.x - c1.x - from.x, y: to.y + c2.y - c1.y - from.y }
    close(m.normal.x * tangent.x + m.normal.y * tangent.y, 0)
    close(Math.hypot(m.normal.x, m.normal.y), 1)
    close(m.x, 200)
    close(m.y, 150)
  })

  it('a wire going up (note above its block) is handled too', () => {
    const m = curveMiddle({ x: 0, y: 300 }, 'top', { x: 0, y: 0 }, 'bottom')
    close(m.y, 150)
    close(Math.abs(m.normal.x), 1)
  })
})

describe('removeButtonSpot', () => {
  const middle = { x: 100, y: 100, normal: { x: 1, y: 0 } }

  it('sits beside the wire, clear of the clickable band around it, at any zoom', () => {
    for (const zoom of [0.25, 1, 4]) {
      const spot = removeButtonSpot(middle, zoom)
      // Distância na tela entre o centro do botão e o fio.
      const onScreen = (spot.x - middle.x) * zoom
      const clickableHalf = 10 * zoom
      const buttonRadius = 11
      expect(onScreen - buttonRadius).toBeGreaterThan(clickableHalf)
    }
  })

  it('keeps the same size on screen whatever the zoom', () => {
    expect(removeButtonSpot(middle, 0.5).scale).toBeCloseTo(2)
    expect(removeButtonSpot(middle, 2).scale).toBeCloseTo(0.5)
  })
})
