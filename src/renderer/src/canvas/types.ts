// Interface do canvas independente da biblioteca (React Flow hoje).

import type { CheckProgress } from '../../../core/checklist'
import type { InkLevel } from '../../../core/ink'
import type { Bounds, Id, Point } from '../../../core/model'
import type { NoteColor, NoteIcon } from '../../../core/style'
import type { StudyBadge } from '../../../core/studyService'
import type { AiPrompt } from './Dock'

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
  /** Cor do primeiro bloco, para uma nota sem cor (só aparece de longe, se ligado); senão null. */
  tint: string | null
}

/** O que a área mostra. */
export type AreaCardData = {
  name: string
  color: string
  collapsed: boolean
  /** Notas dentro dela, contando as das áreas menores. */
  noteCount: number
  /** Cards vencidos (para hoje ou atrasados) dentro dela. */
  dueCount: number
  /** Só na aba Estudos: oferece "Revisar". */
  reviewable: boolean
}

/** Escondido dentro de uma área recolhida. */
interface Hideable {
  hidden?: boolean
}

export type CanvasNode =
  | ({
      id: Id
      kind: 'note'
      position: Point
      categoryIds: Id[]
      /** Está num bloco ou dentro de uma área: no zoom de mapa some, e ficam só os nomes. */
      attached?: boolean
    } & NoteCardData &
      Hideable)
  | ({
      id: Id
      kind: 'block'
      position: Point
      name: string
      color: string
      reviewable: boolean
      /** Quantas notas estão nele: entre dois rótulos que se cobrem de longe, ganha o maior. */
      noteCount: number
    } & Hideable)
  | ({ id: Id; kind: 'area'; position: Point; size: Pick<Bounds, 'w' | 'h'> } & AreaCardData &
      Hideable)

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
  /** Botão "Nova área" da barra do canvas. */
  onCreateArea: (position: Point) => void
  onAreaRename: (id: Id, name: string) => void
  onAreaRenameCancel: () => void
  onAreaRecolor: (id: Id, color: string) => void
  onAreaToggleCollapse: (id: Id) => void
  /** Fim de um redimensionamento pelas alças da área. */
  onAreaResize: (id: Id, rect: Bounds) => void
  onAreaArrange: (id: Id) => void
  onAreaDelete: (id: Id) => void
  /** Só na aba Estudos: revisar os vencidos de dentro. */
  onAreaReview: (id: Id) => void
  /** Clique no nome grande da área (ou "Ir para área"): enquadrar. */
  onAreaFocus: (id: Id) => void
  onInheritColors: (on: boolean) => void
  onShowMinimap: (on: boolean) => void
}

/** Pedido vindo de fora do canvas (a busca, Ctrl+K); `seq` muda a cada pedido. */
export interface CanvasCommand {
  action: 'newNote' | 'newBlock' | 'newArea' | 'fitView'
  seq: number
}

export interface CanvasProps extends CanvasActions {
  /** A doca sai de cena (a barra da seleção fica no lugar dela). */
  dockHidden?: boolean
  aiPrompt?: AiPrompt
  command?: CanvasCommand | null
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /** Notas que casam com a busca (pelo texto ou só pelo significado); null = sem busca ativa. */
  highlight: ReadonlyMap<Id, 'text' | 'semantic'> | null
  /** Tinta da memória dos cards que não estão inteiros; null = sem tinta (aba Notas ou desligada). */
  ink: ReadonlyMap<Id, InkLevel> | null
  /** Pedido para centralizar uma nota (ou enquadrar uma área, com `fit`); `seq` muda a cada pedido. */
  focus: { nodeId: Id | null; seq: number; follow?: boolean; fit?: boolean } | null
  /** Notas e blocos selecionados no canvas (clique, Ctrl+clique ou Shift+arrastar). */
  onSelectionChange?: (noteIds: Id[], blockIds: Id[]) => void
  /** Área com o nome aberto para editar (acabou de nascer). */
  renamingAreaId: Id | null
  /** De longe, nota sem cor usa a cor do bloco (preferência). */
  inheritColors: boolean
  showMinimap: boolean
  /** O usuário pegou ou soltou o canvas, ou uma nota. */
  onUserNavigating?: (active: boolean) => void
  /** Nota aberta no painel lateral (destacada no canvas). */
  openNoteId: Id | null
}
