// Interface do canvas independente da biblioteca (React Flow hoje).

import type { Id, Point } from '../../../core/model'

export type CanvasNode =
  | { id: Id; kind: 'note'; position: Point; title: string; text: string; categoryId: Id | null }
  | { id: Id; kind: 'block'; position: Point; name: string; color: string }

export type CanvasNodeKind = CanvasNode['kind']
export type CanvasEdgeKind = 'note-block' | 'note-note'

export interface CanvasEdge {
  id: Id
  kind: CanvasEdgeKind
  source: Id
  target: Id
  /** Só nos fios nota↔nota: id do Link nos metadados. */
  linkId?: Id
}

export interface CanvasActions {
  onNodeMoved: (id: Id, kind: CanvasNodeKind, position: Point) => void
  onNoteTextChange: (id: Id, text: string) => void
  onBlockRename: (id: Id, name: string) => void
  onCreateNote: (position: Point) => void
  onCreateBlock: (position: Point) => void
  onAddNoteToBlock: (blockId: Id) => void
  /** A ponta do fio de categoria foi solta sobre outro bloco. */
  onNoteCategoryChange: (noteId: Id, blockId: Id) => void
  onLinkCreate: (fromNoteId: Id, toNoteId: Id) => void
  onLinkRemove: (linkId: Id) => void
  /** Duplo clique numa nota vista de longe (só o título): aproximar e editar. */
  onNoteEditRequest: (noteId: Id) => void
}

export interface CanvasProps extends CanvasActions {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /** Notas que casam com a busca (pelo texto ou só pelo significado); null = sem busca ativa. */
  highlight: ReadonlyMap<Id, 'text' | 'semantic'> | null
  /** Pedido para centralizar uma nota; `seq` muda a cada pedido. */
  focus: { noteId: Id; seq: number } | null
  /** Nota recém-criada que abre direto no editor. */
  editingNoteId: Id | null
}
