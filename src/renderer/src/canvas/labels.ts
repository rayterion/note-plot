// Rótulos de longe (nomes de blocos e áreas): têm tamanho fixo na tela, então se cobririam quando o
// zoom afasta. Em vez de sumir, os que se cobrem sobem em degraus, empilhados acima do seu bloco.

import type { Id, Point } from '../../../core/model'
import { LABEL_SCREEN_PX } from './farScale'

/** Altura de um degrau, em "em" da fonte do rótulo. O CSS usa o mesmo valor (--stack). */
export const STACK_EM = 1.6
/** Mais alto que isso o rótulo ficaria longe demais do bloco: some até aproximar. */
export const MAX_STACK = 8

export interface LabelCandidate {
  id: Id
  /** Ponto do canvas ao qual o rótulo pertence (topo do bloco, centro da área). */
  anchor: Point
  text: string
  /** Maior fica no lugar (notas no bloco; áreas sempre). */
  priority: number
  /** Px de tela entre a âncora e o centro do rótulo (acima dela). */
  lift?: number
  /** Multiplica o tamanho da letra, se `font` não vier. */
  scale?: number
  /** Tamanho da letra em px de tela. */
  font?: number
  /** Medidas reais em px de tela, quando quem chama já mediu. */
  width?: number
  height?: number
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Mede a largura do texto (px de tela) numa fonte deste tamanho. */
export type Measure = (text: string, fontPx: number) => number

/** Largura média de uma letra em negrito forte (800) e a folga lateral do rótulo, em "em". */
const BOLD_CHAR_EM = 0.62
const PADDING_EM = 0.9

/** Estimativa generosa: medir curto demais deixa dois rótulos se cobrirem. */
export const estimateWidth: Measure = (text, fontPx) =>
  text.length * fontPx * BOLD_CHAR_EM + fontPx * PADDING_EM

const fontOf = (l: LabelCandidate) => l.font ?? LABEL_SCREEN_PX * (l.scale ?? 1)

/** Retângulo do rótulo na tela (px), subido `step` degraus. */
export function labelBox(
  label: LabelCandidate,
  zoom: number,
  step = 0,
  measure: Measure = estimateWidth
): Box {
  const font = fontOf(label)
  const w = label.width ?? measure(label.text, font)
  const h = label.height ?? font * 1.4
  const cx = label.anchor.x * zoom
  const cy = label.anchor.y * zoom - (label.lift ?? 0) - step * STACK_EM * font
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Quantos degraus cada rótulo sobe para não cobrir nenhum outro: do mais importante para o menos,
 * cada um fica no degrau mais baixo livre. -1 = não coube nem no último degrau (some).
 */
export function stackLabels(
  labels: readonly LabelCandidate[],
  zoom: number,
  measure: Measure = estimateWidth
): Map<Id, number> {
  const order = [...labels].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
  const taken: Box[] = []
  const steps = new Map<Id, number>()
  for (const label of order) {
    let step = -1
    for (let k = 0; k <= MAX_STACK; k++) {
      const box = labelBox(label, zoom, k, measure)
      if (!taken.some((t) => overlaps(t, box))) {
        taken.push(box)
        step = k
        break
      }
    }
    steps.set(label.id, step)
  }
  return steps
}
