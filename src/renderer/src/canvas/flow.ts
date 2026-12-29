// Conversão entre o modelo do canvas e os tipos do React Flow, e detecção do alvo ao soltar um fio.

import { INK_NAMES, type InkLevel } from '../../../core/ink'
import type { Edge, Node } from '@xyflow/react'
import type { Id } from '../../../core/model'
import { facingSides, type Box, type Side, type Sides } from './sides'
import type { AreaCardData, CanvasEdge, CanvasEdgeKind, CanvasNode, NoteCardData } from './types'

export type NoteNode = Node<NoteCardData, 'note'>
export type BlockNode = Node<
  { name: string; color: string; reviewable: boolean; noteCount: number },
  'block'
>
export type AreaNode = Node<AreaCardData, 'area'>
export type FlowNode = NoteNode | BlockNode | AreaNode
export type FlowEdge = Edge<{ kind: CanvasEdgeKind; linkId?: Id }>

/** Pontos que o usuário arrasta para criar fios. */
export const HANDLES = {
  /** No bloco: arrastar até uma nota a põe na categoria. */
  catOut: 'cat-out',
  /** Na nota: até outra nota liga as duas; até um bloco põe a nota na categoria. */
  linkOut: 'link-out'
} as const

export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left']

/** Pontas invisíveis, uma de cada lado do cartão; o fio usa as dos lados que se olham. */
export const sideHandle = (role: 'source' | 'target', side: Side): string =>
  `${role === 'source' ? 's' : 't'}-${side}`

/** Tipo de fio com o botão × no meio (aparece ao passar o mouse ou selecionar). */
export const REMOVABLE_EDGE = 'removable'

export type Removal =
  | { kind: 'category'; noteId: Id; blockId: Id; label: string }
  | { kind: 'link'; linkId: Id; label: string }

/** O que o × de um fio desfaz: tirar a nota do bloco ou remover a ligação entre notas. */
export function removalOf(edge: Pick<FlowEdge, 'source' | 'target' | 'data'>): Removal | null {
  if (edge.data?.kind === 'note-block') {
    return {
      kind: 'category',
      noteId: edge.target,
      blockId: edge.source,
      label: 'Tirar a nota deste bloco'
    }
  }
  if (edge.data?.linkId) return { kind: 'link', linkId: edge.data.linkId, label: 'Remover ligação' }
  return null
}

/** Blocos ficam sob as notas; os fios, sob os dois: nunca cobrem um cartão. As áreas, sob tudo. */
export const BLOCK_Z = -1
export const EDGE_Z = -2
export const AREA_Z = -3

const AREA_CLASS = 'np-area'
/** Nota num bloco ou numa área: no zoom de mapa some (ver styles/canvas.css), ficam os nomes. */
const ATTACHED_CLASS = 'np-attached'

const DEFAULT_SIDES: Record<CanvasEdgeKind, Sides> = {
  'note-block': { source: 'bottom', target: 'top' },
  'note-note': { source: 'right', target: 'left' }
}

const ANIMATE = 'np-animate'

export type MatchKind = 'text' | 'semantic'

/**
 * Preserva o que só o React Flow conhece (medidas, seleção, arrasto) e anima movimentos feitos
 * pelo app. O realce da busca não passa por aqui: ver `searchStyles`.
 */
export function toFlowNodes(nodes: CanvasNode[], previous: FlowNode[]): FlowNode[] {
  const prev = new Map(previous.map((n) => [n.id, n]))
  return nodes.map((n): FlowNode => {
    const old = prev.get(n.id)
    const movedByApp =
      old !== undefined &&
      !old.dragging &&
      (old.position.x !== n.position.x || old.position.y !== n.position.y)
    const animate = movedByApp || (old?.className?.includes(ANIMATE) ?? false)
    const classes = [
      n.kind === 'area' && AREA_CLASS,
      n.kind === 'note' && n.attached && ATTACHED_CLASS,
      animate && ANIMATE
    ].filter(Boolean)
    const className = classes.length > 0 ? classes.join(' ') : undefined
    const position = old?.dragging ? old.position : n.position
    const data = sameData(old, n) ? old!.data : dataOf(n)
    const hidden = n.hidden === true ? true : undefined
    const size = n.kind === 'area' ? n.size : null
    // Nada mudou: devolve o mesmo objeto, e o React Flow nem re-renderiza o nó.
    if (
      old &&
      data === old.data &&
      className === old.className &&
      position.x === old.position.x &&
      position.y === old.position.y &&
      hidden === old.hidden &&
      (size === null || (size.w === old.width && size.h === old.height))
    ) {
      return old
    }
    const common = {
      id: n.id,
      deletable: false,
      measured: old?.measured,
      selected: old?.selected,
      dragging: old?.dragging,
      position,
      className,
      hidden
    }
    if (n.kind === 'note') return { ...common, type: 'note', data: data as NoteNode['data'] }
    if (n.kind === 'block') {
      return { ...common, type: 'block', data: data as BlockNode['data'], zIndex: BLOCK_Z }
    }
    return {
      ...common,
      type: 'area',
      data: data as AreaNode['data'],
      zIndex: AREA_Z,
      width: n.size.w,
      height: n.size.h,
      // Quem arrasta é a aba, na camada por cima do canvas (ver AreaOverlay no Canvas).
      draggable: false,
      selectable: false
    }
  })
}

function dataOf(n: CanvasNode): FlowNode['data'] {
  if (n.kind === 'block') {
    return { name: n.name, color: n.color, reviewable: n.reviewable, noteCount: n.noteCount }
  }
  if (n.kind === 'area') {
    const { name, color, collapsed, noteCount, dueCount, reviewable } = n
    return { name, color, collapsed, noteCount, dueCount, reviewable }
  }
  const { title, preview, long, words, color, icon, study, highlight, tags, checks, tint } = n
  return { title, preview, long, words, color, icon, study, highlight, tags, checks, tint }
}

function sameData(old: FlowNode | undefined, n: CanvasNode): boolean {
  if (!old || old.type !== n.kind) return false
  if (n.kind === 'note') {
    const d = old.data as NoteNode['data']
    return (
      d.title === n.title &&
      d.preview === n.preview &&
      d.long === n.long &&
      d.words === n.words &&
      d.color === n.color &&
      d.icon === n.icon &&
      d.highlight === n.highlight &&
      d.tags.join('\u0000') === n.tags.join('\u0000') &&
      d.checks?.done === n.checks?.done &&
      d.checks?.total === n.checks?.total &&
      d.tint === n.tint &&
      JSON.stringify(d.study) === JSON.stringify(n.study)
    )
  }
  if (n.kind === 'area') {
    const d = old.data as AreaNode['data']
    return (
      d.name === n.name &&
      d.color === n.color &&
      d.collapsed === n.collapsed &&
      d.noteCount === n.noteCount &&
      d.dueCount === n.dueCount &&
      d.reviewable === n.reviewable
    )
  }
  const d = old.data as BlockNode['data']
  return (
    d.name === n.name &&
    d.color === n.color &&
    d.reviewable === n.reviewable &&
    d.noteCount === n.noteCount
  )
}

export interface EdgeOptions {
  /** Posição e tamanho atuais de cada nó; undefined enquanto não foi medido. */
  boxOf: (id: Id) => Box | undefined
  selected?: ReadonlySet<string>
  /** Fios da última vez: os que não mudaram são devolvidos iguais (sem re-renderizar). */
  previous?: readonly FlowEdge[]
}

export function toFlowEdges(
  edges: CanvasEdge[],
  { boxOf, selected, previous = [] }: EdgeOptions
): FlowEdge[] {
  const prev = new Map(previous.map((e) => [e.id, e]))
  return edges.map((e): FlowEdge => {
    const from = boxOf(e.source)
    const to = boxOf(e.target)
    const sides = from && to ? facingSides(from, to) : DEFAULT_SIDES[e.kind]
    const sourceHandle = sideHandle('source', sides.source)
    const targetHandle = sideHandle('target', sides.target)
    const isSelected = selected?.has(e.id) ?? false
    const old = prev.get(e.id)
    if (
      old &&
      old.source === e.source &&
      old.target === e.target &&
      old.sourceHandle === sourceHandle &&
      old.targetHandle === targetHandle &&
      old.selected === isSelected
    ) {
      return old
    }
    const common = {
      id: e.id,
      type: REMOVABLE_EDGE,
      source: e.source,
      target: e.target,
      sourceHandle,
      targetHandle,
      zIndex: EDGE_Z,
      selected: isSelected,
      selectable: true,
      deletable: true
    }
    return e.kind === 'note-block'
      ? {
          ...common,
          className: 'edge-note-block',
          // Só a ponta do bloco se arrasta (até outro bloco).
          reconnectable: 'source',
          data: { kind: e.kind }
        }
      : {
          ...common,
          className: 'edge-note-note',
          reconnectable: false,
          data: { kind: e.kind, linkId: e.linkId }
        }
  })
}

export type DropTarget = { kind: 'note' | 'block'; id: Id }

/** Recebe os elementos sob o ponteiro (do topo para baixo) e devolve a nota ou bloco mais acima. */
export function findDropTarget(elements: Element[]): DropTarget | null {
  for (const el of elements) {
    const hit = el.closest('[data-note-id], [data-block-id]')
    if (!hit) continue
    const noteId = hit.getAttribute('data-note-id')
    if (noteId) return { kind: 'note', id: noteId }
    const blockId = hit.getAttribute('data-block-id')
    if (blockId) return { kind: 'block', id: blockId }
  }
  return null
}

export function pointerOf(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ('changedTouches' in event) {
    const t = event.changedTouches[0]
    return t ? { x: t.clientX, y: t.clientY } : null
  }
  return { x: event.clientX, y: event.clientY }
}

export type MatchState = MatchKind | 'block'

/** Estado de realce de cada nó: nota casou (texto/significado) ou bloco que contém uma nota que casou. */
export function matchStates(
  nodes: CanvasNode[],
  highlight: ReadonlyMap<Id, MatchKind> | null
): Map<Id, MatchState> {
  const states = new Map<Id, MatchState>()
  if (!highlight) return states
  for (const n of nodes) {
    if (n.kind !== 'note') continue
    const match = highlight.get(n.id)
    if (!match) continue
    states.set(n.id, match)
    for (const blockId of n.categoryIds) states.set(blockId, 'block')
  }
  return states
}

export interface KeyedStore<T> {
  get(id: Id): T | undefined
  subscribe(id: Id, listener: () => void): () => void
  set(states: ReadonlyMap<Id, T>): void
}

export type MatchStore = KeyedStore<MatchState>
export type InkStore = KeyedStore<InkLevel>

/** Marca o nó desbotado. A dica diz o nível em palavras: a informação não depende só da cor. */
export function inkAttributes(level: InkLevel | undefined): {
  'data-ink'?: InkLevel
  title?: string
} {
  if (level === undefined) return {}
  return { 'data-ink': level, title: `Memória: ${INK_NAMES[level]}` }
}

/**
 * Guarda o realce fora dos nós do React Flow. Cada nó assina só o próprio estado, então a cada
 * tecla re-renderizam apenas as notas que entraram ou saíram do resultado — e não milhares.
 */
export function createMatchStore(): MatchStore {
  return createKeyedStore<MatchState>()
}

/** Estado por id; cada assinante só é avisado quando o estado do seu id muda. */
export function createKeyedStore<T>(): KeyedStore<T> {
  let current: ReadonlyMap<Id, T> = new Map()
  const listeners = new Map<Id, Set<() => void>>()
  return {
    get: (id) => current.get(id),
    subscribe(id, listener) {
      const set = listeners.get(id) ?? new Set()
      set.add(listener)
      listeners.set(id, set)
      return () => {
        set.delete(listener)
        if (set.size === 0) listeners.delete(id)
      }
    },
    set(next) {
      const previous = current
      current = next
      const changed = new Set<Id>()
      for (const [id, state] of next) if (previous.get(id) !== state) changed.add(id)
      for (const id of previous.keys()) if (!next.has(id)) changed.add(id)
      for (const id of changed) listeners.get(id)?.forEach((l) => l())
    }
  }
}
