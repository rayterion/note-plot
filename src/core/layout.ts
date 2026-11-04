// Geometria do canvas: espaço ocupado, vaga livre mais próxima e vagas em volta de um bloco.

import type { Block, Point } from './model'

export interface Size {
  w: number
  h: number
}

export interface Rect extends Size {
  x: number
  y: number
}

/** Área reservada por um cartão de nota (já inclui folga entre cartões). */
export const NOTE_FOOTPRINT: Size = { w: 240, h: 180 }
export const BLOCK_FOOTPRINT: Size = { w: 240, h: 100 }

/** Colunas da grade embaixo de um bloco. */
export const BLOCK_COLUMNS = 3
const COLUMNS = BLOCK_COLUMNS
const SEARCH_STEP = 20
const SEARCH_MAX = 4000

export const rectAt = ({ x, y }: Point, { w, h }: Size): Rect => ({ x, y, w, h })

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

const isFree = (p: Point, size: Size, occupied: Rect[]): boolean => {
  const r = rectAt(p, size)
  return !occupied.some((o) => overlaps(o, r))
}

/** Ponto livre mais próximo de `desired`, procurando em anéis cada vez maiores. */
export function findFreeSpot(desired: Point, occupied: Rect[], size: Size = NOTE_FOOTPRINT): Point {
  if (isFree(desired, size, occupied)) return desired
  const reach = SEARCH_MAX + Math.max(size.w, size.h)
  const nearby = occupied.filter(
    (o) => Math.abs(o.x - desired.x) < reach && Math.abs(o.y - desired.y) < reach
  )
  for (let r = SEARCH_STEP; r <= SEARCH_MAX; r += SEARCH_STEP) {
    const ring: Point[] = []
    for (let d = -r; d <= r; d += SEARCH_STEP) {
      ring.push(
        { x: desired.x + d, y: desired.y - r },
        { x: desired.x + d, y: desired.y + r },
        { x: desired.x - r, y: desired.y + d },
        { x: desired.x + r, y: desired.y + d }
      )
    }
    ring.sort((a, b) => distance(a, desired) - distance(b, desired))
    const spot = ring.find((p) => isFree(p, size, nearby))
    if (spot) return spot
  }
  return desired
}

/** Primeira vaga livre na grade abaixo do bloco. */
export function slotNearBlock(block: Block, occupied: Rect[]): Point {
  const top = block.position.y + BLOCK_FOOTPRINT.h
  for (let row = 0; row < 100; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const p = { x: block.position.x + col * NOTE_FOOTPRINT.w, y: top + row * NOTE_FOOTPRINT.h }
      if (isFree(p, NOTE_FOOTPRINT, occupied)) return p
    }
  }
  return findFreeSpot({ x: block.position.x, y: top }, occupied)
}

/** Onde entram as notas sem metadados (criadas por fora do app). */
export const inboxAnchor = (): Point => ({ x: -400, y: 0 })

/**
 * `count` vagas numa grade a partir de `origin`, linha por linha, pulando células ocupadas.
 * Usado pelos botões de organizar.
 */
export function fillGrid(
  origin: Point,
  count: number,
  occupied: readonly Rect[],
  columns: number
): Point[] {
  const taken = [...occupied]
  const spots: Point[] = []
  for (let cell = 0; spots.length < count; cell++) {
    const p = {
      x: origin.x + (cell % columns) * NOTE_FOOTPRINT.w,
      y: origin.y + Math.floor(cell / columns) * NOTE_FOOTPRINT.h
    }
    if (!isFree(p, NOTE_FOOTPRINT, taken)) continue
    spots.push(p)
    taken.push(rectAt(p, NOTE_FOOTPRINT))
  }
  return spots
}
