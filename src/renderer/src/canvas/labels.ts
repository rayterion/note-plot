// Rótulos de longe (nomes de blocos e áreas): têm tamanho fixo na tela, então se cobrem quando o
// zoom afasta. Entre dois que se cobrem, fica o mais importante; o outro some até aproximar.

import type { Id, Point } from '../../../core/model'
import { LABEL_SCREEN_PX } from './farScale'

export interface LabelCandidate {
  id: Id
  /** Centro do rótulo, no canvas. */
  anchor: Point
  text: string
  /** Maior ganha (notas no bloco; áreas sempre na frente). */
  priority: number
  /** Multiplica o tamanho da letra (o nome da área é maior). */
  scale?: number
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Largura média de uma letra em relação ao tamanho da fonte, e a folga em volta do texto. */
const CHAR_EM = 0.6
const PADDING_PX = 16

/** Retângulo do rótulo na tela (px), centrado na âncora. */
export function labelBox(label: LabelCandidate, zoom: number): Box {
  const font = LABEL_SCREEN_PX * (label.scale ?? 1)
  const w = label.text.length * font * CHAR_EM + PADDING_PX
  const h = font * 1.4
  return { x: label.anchor.x * zoom - w / 2, y: label.anchor.y * zoom - h / 2, w, h }
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Quem some: do mais importante para o menos, cada um só entra se não cobrir um que já entrou. */
export function hiddenLabels(labels: readonly LabelCandidate[], zoom: number): Set<Id> {
  const order = [...labels].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
  const placed: Box[] = []
  const hidden = new Set<Id>()
  for (const label of order) {
    const box = labelBox(label, zoom)
    if (placed.some((p) => overlaps(p, box))) hidden.add(label.id)
    else placed.push(box)
  }
  return hidden
}
