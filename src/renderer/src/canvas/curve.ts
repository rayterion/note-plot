// Meio do fio (a mesma curva que o React Flow desenha) e onde fica o botão × ao lado dele.

import type { Side } from './sides'

export interface Point {
  x: number
  y: number
}

export interface CurveMiddle extends Point {
  /** Vetor unitário perpendicular ao fio naquele ponto. */
  normal: Point
}

const CURVATURE = 0.25

/** Igual ao React Flow (getBezierPath): quanto o ponto de controle se afasta da ponta. */
function controlOffset(distance: number): number {
  return distance >= 0 ? 0.5 * distance : CURVATURE * 25 * Math.sqrt(-distance)
}

function control(side: Side, from: Point, to: Point): Point {
  switch (side) {
    case 'left':
      return { x: from.x - controlOffset(from.x - to.x), y: from.y }
    case 'right':
      return { x: from.x + controlOffset(to.x - from.x), y: from.y }
    case 'top':
      return { x: from.x, y: from.y - controlOffset(from.y - to.y) }
    case 'bottom':
      return { x: from.x, y: from.y + controlOffset(to.y - from.y) }
  }
}

/** Ponto da curva em t = 0,5 (o mesmo do rótulo do React Flow) e a perpendicular ali. */
export function curveMiddle(
  source: Point,
  sourceSide: Side,
  target: Point,
  targetSide: Side
): CurveMiddle {
  const c1 = control(sourceSide, source, target)
  const c2 = control(targetSide, target, source)
  const x = 0.125 * source.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * target.x
  const y = 0.125 * source.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * target.y
  // Derivada da cúbica em t = 0,5 (a menos de um fator).
  const tx = target.x + c2.x - c1.x - source.x
  const ty = target.y + c2.y - c1.y - source.y
  const length = Math.hypot(tx, ty) || 1
  // Perpendicular; sempre para o mesmo lado (direita/cima), para o botão não "pular".
  let normal = { x: -ty / length, y: tx / length }
  if (normal.x < 0 || (normal.x === 0 && normal.y > 0)) normal = { x: -normal.x, y: -normal.y }
  return { x, y, normal }
}

/** Metade da faixa clicável em volta do fio (interactionWidth padrão do React Flow = 20). */
const CLICKABLE_HALF = 10
/** Raio do botão na tela, mais uma folga. */
const BUTTON_CLEARANCE = 11 + 6

/**
 * Centro do botão × (em coordenadas do canvas) e a escala que o mantém do mesmo tamanho na tela.
 * Fica fora da faixa clicável do fio: clicar no fio para selecioná-lo nunca acerta o ×.
 */
export function removeButtonSpot(
  middle: CurveMiddle,
  zoom: number
): { x: number; y: number; scale: number } {
  const distance = CLICKABLE_HALF + BUTTON_CLEARANCE / zoom
  return {
    x: middle.x + middle.normal.x * distance,
    y: middle.y + middle.normal.y * distance,
    scale: 1 / zoom
  }
}
