// Interface do canvas independente da biblioteca (React Flow hoje).

import type { Id, Point } from '../../../core/model'

export type CanvasNode =
  | { id: Id; kind: 'note'; position: Point; title: string; text: string }
  | { id: Id; kind: 'block'; position: Point; name: string; color: string }

export type CanvasNodeKind = CanvasNode['kind']
export type CanvasEdgeKind = 'note-block' | 'note-note'

export interface CanvasEdge {
  id: Id
  kind: CanvasEdgeKind
  source: Id
  target: Id
}

export interface CanvasActions {
  onNodeMoved: (id: Id, kind: CanvasNodeKind, position: Point) => void
  onNoteTextChange: (id: Id, text: string) => void
  onBlockRename: (id: Id, name: string) => void
  onCreateNote: (position: Point) => void
  onCreateBlock: (position: Point) => void
  onAddNoteToBlock: (blockId: Id) => void
}

export interface CanvasProps extends CanvasActions {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
}
