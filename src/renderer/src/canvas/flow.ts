// Conversão entre o modelo do canvas e os tipos do React Flow, e detecção do alvo ao soltar um fio.

import type { Edge, Node } from '@xyflow/react'
import type { Id } from '../../../core/model'
import type { CanvasEdge, CanvasNode } from './types'

export type NoteNode = Node<{ title: string; text: string }, 'note'>
export type BlockNode = Node<{ name: string; color: string }, 'block'>
export type FlowNode = NoteNode | BlockNode
export type FlowEdge = Edge<{ linkId?: Id }>

export const HANDLES = {
  catOut: 'cat-out',
  catIn: 'cat-in',
  linkOut: 'link-out',
  linkIn: 'link-in'
} as const

const ANIMATE = 'np-animate'
const MATCH = 'np-match'
const DIM = 'np-dim'
const RELATED = 'np-related'

export type MatchKind = 'text' | 'semantic'

/**
 * Preserva o que só o React Flow conhece (medidas, seleção, arrasto), anima movimentos feitos
 * pelo app e marca o resultado da busca (casa acende, o resto esmaece).
 */
export function toFlowNodes(
  nodes: CanvasNode[],
  previous: FlowNode[],
  highlight: ReadonlyMap<Id, MatchKind> | null = null
): FlowNode[] {
  const prev = new Map(previous.map((n) => [n.id, n]))
  const litBlocks = new Set<Id>()
  if (highlight) {
    for (const n of nodes) {
      if (n.kind === 'note' && n.categoryId && highlight.has(n.id)) litBlocks.add(n.categoryId)
    }
  }
  return nodes.map((n): FlowNode => {
    const old = prev.get(n.id)
    const movedByApp =
      old !== undefined &&
      !old.dragging &&
      (old.position.x !== n.position.x || old.position.y !== n.position.y)
    const animate = movedByApp || (old?.className?.includes(ANIMATE) ?? false)
    const match = n.kind === 'note' ? highlight?.get(n.id) : undefined
    const searchClass =
      highlight === null
        ? null
        : n.kind === 'note'
          ? match === 'text'
            ? MATCH
            : match === 'semantic'
              ? RELATED
              : DIM
          : litBlocks.has(n.id)
            ? null
            : DIM
    const className = [animate && ANIMATE, searchClass].filter(Boolean).join(' ') || undefined
    const common = {
      id: n.id,
      deletable: false,
      measured: old?.measured,
      selected: old?.selected,
      dragging: old?.dragging,
      position: old?.dragging ? old.position : n.position,
      className
    }
    return n.kind === 'note'
      ? { ...common, type: 'note', data: { title: n.title, text: n.text } }
      : { ...common, type: 'block', data: { name: n.name, color: n.color }, zIndex: -1 }
  })
}

export function toFlowEdges(edges: CanvasEdge[]): FlowEdge[] {
  return edges.map((e) =>
    e.kind === 'note-block'
      ? {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: HANDLES.catOut,
          targetHandle: HANDLES.catIn,
          className: 'edge-note-block',
          reconnectable: 'source',
          selectable: false,
          deletable: false
        }
      : {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: HANDLES.linkOut,
          targetHandle: HANDLES.linkIn,
          className: 'edge-note-note',
          reconnectable: false,
          selectable: true,
          deletable: true,
          data: { linkId: e.linkId }
        }
  )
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
