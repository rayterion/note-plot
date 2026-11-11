// Interface do canvas independente da biblioteca (React Flow hoje).

import type { CheckProgress } from '../../../core/checklist'
import type { InkLevel } from '../../../core/ink'
import type { Id, Point } from '../../../core/model'
import type { NoteColor, NoteIcon } from '../../../core/style'
import type { StudyBadge } from '../../../core/studyService'

/** O que o cartão mostra (nunca o texto completo). Alias de tipo: o React Flow exige Record. */
export type NoteCardData = {
  title: string
  preview: string
  long: boolean
  words: number
  color: NoteColor | null
  icon: NoteIcon | null
  /** Selo de estudo (só no espaço Estudos). */
  study: StudyBadge | null
  /** Dia do destaque, se a nota está em destaque hoje; senão, null. */
  highlight: string | null
  tags: string[]
  checks: CheckProgress | null
}

export type CanvasNode =
  | ({ id: Id; kind: 'note'; position: Point; categoryIds: Id[] } & NoteCardData)
  | { id: Id; kind: 'block'; position: Point; name: string; color: string; reviewable: boolean }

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
  onNoteOpen: (id: Id) => void
  onNoteCopy: (id: Id) => void
  /** Botão direito num cartão: posição na tela para o menu. */
  onNoteContextMenu: (id: Id, x: number, y: number) => void
  onNoteSelect: (id: Id) => void
  /** Botão "Dispensar" do cartão em destaque. */
  onNoteHighlightDismiss: (id: Id) => void
  /** Caixinha de uma tarefa do cartão: marca ou desmarca no .txt. */
  onNoteCheckToggle: (id: Id, index: number) => void
  /** Clique numa tag do cartão: busca as notas com ela. */
  onNoteTagClick: (tag: string) => void
  /** Botão "Revisar" de um bloco da aba Estudos. */
  onBlockReview: (blockId: Id) => void
  onBlockDelete: (blockId: Id) => void
  /** Botão "Organizar" do bloco. */
  onBlockArrange: (blockId: Id) => void
  /** Botão "Organizar tudo" da barra do canvas. */
  onArrangeAll: () => void
  onBlockRename: (id: Id, name: string) => void
  onCreateNote: (position: Point) => void
  onCreateBlock: (position: Point) => void
  onAddNoteToBlock: (blockId: Id) => void
  /** Fio puxado da nota até um bloco (ou do bloco até a nota): põe a nota no bloco. */
  onNoteCategoryAdd: (noteId: Id, blockId: Id) => void
  /** Fio de categoria selecionado e apagado: tira a nota do bloco. */
  onNoteCategoryRemove: (noteId: Id, blockId: Id) => void
  /** A ponta do fio de categoria foi solta sobre outro bloco. */
  onNoteCategoryMove: (noteId: Id, fromBlockId: Id, toBlockId: Id) => void
  onLinkCreate: (fromNoteId: Id, toNoteId: Id) => void
  onLinkRemove: (linkId: Id) => void
  /** Duplo clique numa nota vista de longe (só o título): aproximar e abrir.*/
  onNoteEditRequest: (noteId: Id) => void
}

export interface CanvasProps extends CanvasActions {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /** Notas que casam com a busca (pelo texto ou só pelo significado); null = sem busca ativa. */
  highlight: ReadonlyMap<Id, 'text' | 'semantic'> | null
  /** Tinta da memória dos cards que não estão inteiros; null = sem tinta (aba Notas ou desligada). */
  ink: ReadonlyMap<Id, InkLevel> | null
  /** Pedido para centralizar uma nota; `seq` muda a cada pedido. */
  focus: { nodeId: Id | null; seq: number; follow?: boolean } | null
  /** Notas selecionadas no canvas (clique, Ctrl+clique ou Shift+arrastar). */
  onSelectionChange?: (noteIds: Id[]) => void
  /** O usuário pegou ou soltou o canvas, ou uma nota. */
  onUserNavigating?: (active: boolean) => void
  /** Nota aberta no painel lateral (destacada no canvas). */
  openNoteId: Id | null
}
