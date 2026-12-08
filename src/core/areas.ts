// Áreas: regiões coloridas do canvas. Quem está dentro é decidido pela posição (o centro do cartão
// dentro do retângulo), nunca gravado: nada fica dessincronizado se a pasta mudar por fora.

import { BLOCK_FOOTPRINT, NOTE_FOOTPRINT, rectAt, type Rect } from './layout'
import type { Area, Id, Point, Space } from './model'

/** Folga entre a borda da área e os cartões de dentro. */
export const AREA_PADDING = 40
/** Em cima a folga é maior: ali fica a aba com o nome. */
export const AREA_HEADER = 64
export const AREA_MIN = { w: 320, h: 220 } as const

/** Tons suaves (o fundo ainda é misturado com o papel); o usuário pode escolher qualquer outro. */
export const AREA_COLORS: readonly { name: string; hex: string }[] = [
  { name: 'Céu', hex: '#7fb4ec' },
  { name: 'Menta', hex: '#7ccaa6' },
  { name: 'Areia', hex: '#e2bd62' },
  { name: 'Pêssego', hex: '#f0a77e' },
  { name: 'Coral', hex: '#e9857a' },
  { name: 'Rosa', hex: '#e598bb' },
  { name: 'Lavanda', hex: '#b39ae6' },
  { name: 'Sálvia', hex: '#9fbd8f' },
  { name: 'Limão', hex: '#cdd66b' },
  { name: 'Ardósia', hex: '#98a6bc' }
]

const HEX = /^#[0-9a-f]{6}$/i

/** Só #rrggbb: a cor vai parar numa variável CSS e não pode carregar mais nada. */
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

export const centerOf = ({ x, y, w, h }: Rect): Point => ({ x: x + w / 2, y: y + h / 2 })

/** A borda de cima e a da esquerda contam; a de baixo e a da direita, não (sem empate entre vizinhas). */
export const containsPoint = (r: Rect, p: Point): boolean =>
  p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h

const size = (r: Rect) => r.w * r.h

/** Algo que pode estar dentro de uma área: nota, bloco ou outra área menor. */
export interface AreaItem {
  id: Id
  kind: 'note' | 'block' | 'area'
  rect: Rect
}

/**
 * Quem está dentro da área: o centro dentro do retângulo. Uma área só entra em outra maior que ela,
 * então duas áreas nunca se contêm uma à outra.
 */
export function membersOf(area: Pick<Area, 'id' | 'rect'>, items: readonly AreaItem[]): Id[] {
  return items
    .filter(
      (item) =>
        item.id !== area.id &&
        (item.kind !== 'area' || size(item.rect) < size(area.rect)) &&
        containsPoint(area.rect, centerOf(item.rect))
    )
    .map((item) => item.id)
}

interface Placed {
  id: Id
  position: Point
  space?: Space
}

/** Notas, blocos e áreas de um espaço como itens de área (sem espaço = Notas). */
export function areaItemsOf(
  board: {
    notes: readonly Placed[]
    blocks: readonly Placed[]
    areas: readonly Pick<Area, 'id' | 'rect' | 'space'>[]
  },
  space: Space
): AreaItem[] {
  const here = (x: { space?: Space }) => (x.space ?? 'notes') === space
  return [
    ...board.notes
      .filter(here)
      .map((n): AreaItem => ({ id: n.id, kind: 'note', rect: rectAt(n.position, NOTE_FOOTPRINT) })),
    ...board.blocks.filter(here).map((b): AreaItem => ({
      id: b.id,
      kind: 'block',
      rect: rectAt(b.position, BLOCK_FOOTPRINT)
    })),
    ...board.areas.filter(here).map((a): AreaItem => ({ id: a.id, kind: 'area', rect: a.rect }))
  ]
}

/**
 * Quem está dentro, descendo pelas áreas menores: o que está numa área de dentro também é desta,
 * mesmo a parte dela que passa da borda. É o que vai junto quando a área se move.
 */
export function deepMembersOf(
  area: Pick<Area, 'id' | 'rect'>,
  items: readonly AreaItem[]
): AreaItem[] {
  const byId = new Map(items.map((i) => [i.id, i]))
  const found = new Map<Id, AreaItem>()
  const visit = (a: Pick<Area, 'id' | 'rect'>) => {
    for (const id of membersOf(a, items)) {
      if (found.has(id) || id === area.id) continue
      const item = byId.get(id)!
      found.set(id, item)
      if (item.kind === 'area') visit({ id, rect: item.rect })
    }
  }
  visit(area)
  return [...found.values()]
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y
  }
}

/** O espaço que um cartão pede dentro de uma área: ele mais a folga (maior em cima). */
const padded = (r: Rect): Rect => ({
  x: r.x - AREA_PADDING,
  y: r.y - AREA_HEADER,
  w: r.w + AREA_PADDING * 2,
  h: r.h + AREA_HEADER + AREA_PADDING
})

/** O retângulo crescido para caber `inner` com folga. Nunca encolhe. */
export const growToFit = (rect: Rect, inner: Rect): Rect => union(rect, padded(inner))

export const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

/**
 * Áreas que precisam crescer para caber os cartões soltos dentro delas (pelo centro). Uma área que
 * cresce além da área maior em que está faz essa crescer também. Devolve só as que mudaram.
 */
export function growAreas<A extends Area>(areas: readonly A[], rects: readonly Rect[]): A[] {
  const current = new Map(areas.map((a) => [a.id, a]))
  const changed = new Set<Id>()
  let pending: Rect[] = [...rects]
  // Cada volta só sobe um nível de aninhamento: no máximo uma volta por área.
  for (let round = 0; round <= areas.length && pending.length > 0; round++) {
    const next: Rect[] = []
    for (const r of pending) {
      for (const a of current.values()) {
        // Uma área não cresce por causa dela mesma nem de uma maior.
        if (sameRect(a.rect, r) || size(r) >= size(a.rect)) continue
        if (!containsPoint(a.rect, centerOf(r))) continue
        const rect = growToFit(a.rect, r)
        if (sameRect(rect, a.rect)) continue
        current.set(a.id, { ...a, rect })
        changed.add(a.id)
        next.push(rect)
      }
    }
    pending = next
  }
  return [...changed].map((id) => current.get(id)!)
}

/** Garante o tamanho mínimo sem sair do lugar; número quebrado vira o mínimo. */
function atLeastMin(r: Rect): Rect {
  const ok = (n: number) => Number.isFinite(n)
  return {
    x: ok(r.x) ? r.x : 0,
    y: ok(r.y) ? r.y : 0,
    w: ok(r.w) && r.w > AREA_MIN.w ? r.w : AREA_MIN.w,
    h: ok(r.h) && r.h > AREA_MIN.h ? r.h : AREA_MIN.h
  }
}

/** Área nova em volta destes cartões ("Agrupar em área"); null se não há nada para envolver. */
export function areaAround(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  const box = padded(rects.reduce(union))
  const w = Math.max(box.w, AREA_MIN.w)
  const h = Math.max(box.h, AREA_MIN.h)
  return { x: box.x - (w - box.w) / 2, y: box.y - (h - box.h) / 2, w, h }
}

/** Redimensionar não deixa ninguém de fora: a borda para no último cartão de dentro. */
export function clampAreaRect(requested: Rect, members: readonly Rect[]): Rect {
  const base = atLeastMin(requested)
  return members.reduce((r, m) => growToFit(r, m), base)
}

/** Canto onde começa a grade do "Organizar" de uma área. */
export const areaGridOrigin = (r: Rect): Point => ({ x: r.x + AREA_PADDING, y: r.y + AREA_HEADER })

/** Quantas colunas de notas cabem na largura da área (pelo menos uma). */
export const areaColumns = (r: Rect): number =>
  Math.max(1, Math.floor((r.w - AREA_PADDING * 2) / NOTE_FOOTPRINT.w))
