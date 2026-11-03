// Interface do canvas independente da biblioteca (React Flow hoje).

import type { Id, Point } from '../../../core/model'

export type CanvasNodeKind = 'note' | 'block'
export type CanvasEdgeKind = 'note-block' | 'note-note'

export interface CanvasNode {
  id: Id
  kind: CanvasNodeKind
  position: Point
  label: string
}

export interface CanvasEdge {
  id: Id
  kind: CanvasEdgeKind
  source: Id
  target: Id
}

export interface CanvasProps {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  onNodeMoved?: (id: Id, position: Point) => void
}
