// Posições iniciais. A atração física em volta do bloco vem na Fase 2.

import type { Block, Point } from './model'

const CARD_W = 240
const CARD_H = 160
const COLUMNS = 3
const BLOCK_GAP = 100
const INBOX_X = -400

export function positionNearBlock(block: Block, index: number): Point {
  const col = index % COLUMNS
  const row = Math.floor(index / COLUMNS)
  return {
    x: block.position.x + col * CARD_W,
    y: block.position.y + BLOCK_GAP + row * CARD_H
  }
}

/** Coluna de entrada para notas sem metadados (criadas por fora do app). */
export function inboxPosition(index: number): Point {
  return { x: INBOX_X, y: index * CARD_H }
}
